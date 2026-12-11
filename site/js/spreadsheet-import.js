/* ===== Google Sheet file import (copy-only preview feature) ===== */
(function(){
  const SHEET_IMPORT_ACCEPT = ".xlsx,.xls,.csv,.tsv,.txt";
  const SHEETJS_CDN = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
  const COUPON_GRID_COLS = 5;
  const COUPON_GRID_ROWS = 2;
  const DEFAULT_STATUS_TEXT = "\uAD6C\uAE00 \uC2DC\uD2B8 \uD30C\uC77C(.xlsx/.csv) \uBD88\uB7EC\uC624\uAE30";
  const AUTO_SYNC_STORAGE_KEY = "coupon_sheet_auto_sync_v1";
  const AUTO_SYNC_DEFAULT_INTERVAL_MS = 60000;
  const AUTO_SYNC_MIN_INTERVAL_MS = 15000;
  const AUTO_SYNC_MAX_INTERVAL_MS = 600000;

  let sheetJSImportLoader = null;
  let statusResetTimer = null;
  const ui = {
    area:null,
    btn:null,
    input:null,
    meta:null,
    autoSyncTimer:null,
    autoSyncBusy:false,
    autoSyncLastSignature:""
  };

  const TRUE_TOKENS = new Set([
    "true","t","1","y","yes","o","ok","done","checked","check",
    "\uC644\uB8CC","\uD074\uB9AC\uC5B4","\uCCB4\uD06C","\u2713","\u2714","\u2611","\u25CF","\u25A0"
  ]);
  const FALSE_TOKENS = new Set([
    "false","f","0","n","no","x","unchecked","uncheck",
    "\uBBF8\uC644\uB8CC","\uBBF8\uCCB4\uD06C","\u2610","\u25A1","-"
  ]);

  function setImportStatus(message, isError, sticky){
    if(!ui.meta || !ui.area) return;
    ui.meta.textContent = message || DEFAULT_STATUS_TEXT;
    ui.area.classList.toggle("error", !!isError);
    if(statusResetTimer){
      clearTimeout(statusResetTimer);
      statusResetTimer = null;
    }
    if(!sticky){
      statusResetTimer = setTimeout(()=>{
        if(!ui.meta || !ui.area) return;
        ui.meta.textContent = DEFAULT_STATUS_TEXT;
        ui.area.classList.remove("error");
      }, 4200);
    }
  }

  function setImportBusy(isBusy){
    if(!ui.area || !ui.btn) return;
    ui.area.classList.toggle("loading", !!isBusy);
    ui.btn.disabled = !!isBusy;
  }



  function normalizeCellText(value){
    if(value === null || value === undefined) return "";
    return String(value).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  function normalizeUserName(raw){
    let name = normalizeCellText(raw);
    if(!name) return "";
    name = name.replace(/^[\-\u2022\u2023\u25E6]+\s*/, "");
    name = name.replace(/\s*\uB2D8$/, "");
    name = name.replace(/\s*[:\uFF1A]$/, "");
    name = name.trim();
    if(!name) return "";
    if(name.length > 24) return "";
    if(!/[0-9A-Za-z\uAC00-\uD7A3]/.test(name)) return "";
    return name;
  }

  function parseCheckboxToken(value){
    if(value === true) return 1;
    if(value === false) return 0;
    if(typeof value === "number"){
      if(value === 1) return 1;
      if(value === 0) return 0;
    }
    const text = normalizeCellText(value).toLowerCase();
    if(!text) return null;
    if(TRUE_TOKENS.has(text)) return 1;
    if(FALSE_TOKENS.has(text)) return 0;
    return null;
  }

  function getSheetCell(aoa, rowIdx, colIdx){
    if(rowIdx < 0 || colIdx < 0) return "";
    const row = aoa[rowIdx];
    if(!row || colIdx >= row.length) return "";
    return row[colIdx];
  }

  function detectDelimiter(text){
    const firstLine = (text.split(/\r?\n/, 1)[0] || "");
    const comma = (firstLine.match(/,/g) || []).length;
    const tab = (firstLine.match(/\t/g) || []).length;
    const semi = (firstLine.match(/;/g) || []).length;
    if(tab >= comma && tab >= semi && tab > 0) return "\t";
    if(semi > comma && semi > 0) return ";";
    return ",";
  }

  function parseDelimitedText(text, delimiter){
    const rows = [];
    let row = [];
    let cell = "";
    let inQuotes = false;
    for(let i=0;i<text.length;i++){
      const ch = text[i];
      if(ch === "\""){
        if(inQuotes && text[i+1] === "\""){
          cell += "\"";
          i++;
        }else{
          inQuotes = !inQuotes;
        }
        continue;
      }
      if(!inQuotes && ch === delimiter){
        row.push(cell);
        cell = "";
        continue;
      }
      if(!inQuotes && (ch === "\n" || ch === "\r")){
        if(ch === "\r" && text[i+1] === "\n") i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
        continue;
      }
      cell += ch;
    }
    if(cell.length > 0 || row.length > 0){
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  function clampAutoSyncInterval(ms){
    const value = Number(ms);
    if(!Number.isFinite(value)) return AUTO_SYNC_DEFAULT_INTERVAL_MS;
    return Math.max(AUTO_SYNC_MIN_INTERVAL_MS, Math.min(AUTO_SYNC_MAX_INTERVAL_MS, Math.round(value)));
  }

  function readAutoSyncConfig(){
    const fallback = { enabled:false, url:"", intervalMs:AUTO_SYNC_DEFAULT_INTERVAL_MS };
    try{
      const raw = localStorage.getItem(AUTO_SYNC_STORAGE_KEY);
      if(!raw) return fallback;
      const parsed = JSON.parse(raw);
      if(!parsed || typeof parsed !== "object") return fallback;
      const url = normalizeCellText(parsed.url);
      const enabled = !!parsed.enabled && !!url;
      return {
        enabled,
        url,
        intervalMs: clampAutoSyncInterval(parsed.intervalMs)
      };
    }catch{
      return fallback;
    }
  }

  function writeAutoSyncConfig(next){
    const payload = {
      enabled: !!(next && next.enabled),
      url: normalizeCellText(next && next.url),
      intervalMs: clampAutoSyncInterval(next && next.intervalMs)
    };
    if(!payload.url) payload.enabled = false;
    localStorage.setItem(AUTO_SYNC_STORAGE_KEY, JSON.stringify(payload));
    return payload;
  }

  function clearAutoSyncTimer(){
    if(ui.autoSyncTimer){
      clearInterval(ui.autoSyncTimer);
      ui.autoSyncTimer = null;
    }
  }

  function normalizeAutoSyncUrlInput(raw){
    const text = normalizeCellText(raw);
    if(!text) return "";

    const mdMatch = text.match(/\((https?:\/\/[^)\s]+)\)/i);
    if(mdMatch) return mdMatch[1].trim();

    const angleMatch = text.match(/^<\s*(https?:\/\/[^>]+)\s*>$/i);
    if(angleMatch) return angleMatch[1].trim();

    return text;
  }
  function resolvePublishedCsvUrl(url){
    if(!/docs\.google\.com\/spreadsheets\/d\/e\//i.test(url)) return url;
    if(/\/pub\?output=csv/i.test(url)) return url;
    if(/\/pubhtml/i.test(url)) return url.replace(/\/pubhtml.*/i, "/pub?output=csv");
    return url;
  }

  function resolveAutoSyncSource(rawUrl){
    const input = normalizeAutoSyncUrlInput(rawUrl);
    if(!input) return null;

    const url = resolvePublishedCsvUrl(input);
    if(/^https?:\/\/.+\.(csv|tsv|txt)(\?|#|$)/i.test(url) || /[?&](output|format)=csv(&|$)/i.test(url)){
      return { kind:"csv", url };
    }

        const sheetMatch = url.match(/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/i);
    if(sheetMatch){
      const gidMatch = url.match(/[?&]gid=(\d+)/i);
      const gid = gidMatch ? gidMatch[1] : "0";
      return {
        kind:"csv",
        url:`https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=csv&gid=${encodeURIComponent(gid)}`
      };
    }

    if(/^https?:\/\//i.test(url)){
      return { kind:"csv", url };
    }
    return null;
  }

  function gvizCellToValue(cell){
    if(!cell) return "";
    const value = cell.v;
    if(value === null || value === undefined){
      return normalizeCellText(cell.f || "");
    }
    if(value instanceof Date){
      const y = value.getFullYear();
      const m = String(value.getMonth()+1).padStart(2, "0");
      const d = String(value.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
    return value;
  }

  function gvizResponseToAoa(resp){
    const table = resp && resp.table;
    if(!table || !Array.isArray(table.rows)) return [];
    const colCount = Array.isArray(table.cols) ? table.cols.length : 0;
    return table.rows.map(row=>{
      const out = Array.from({length:colCount}, ()=>"");
      const cells = row && Array.isArray(row.c) ? row.c : [];
      for(let i=0;i<colCount;i++){
        out[i] = gvizCellToValue(cells[i]);
      }
      return out;
    });
  }

  function fetchGvizAoa(source){
    return new Promise((resolve, reject)=>{
      const callbackName = `__sheetSyncCb_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const tqx = `out:json;responseHandler:${callbackName}`;
      const queryUrl = `https://docs.google.com/spreadsheets/d/${source.spreadsheetId}/gviz/tq?gid=${encodeURIComponent(source.gid)}&headers=0&tqx=${encodeURIComponent(tqx)}`;

      const script = document.createElement("script");
      let settled = false;

      function cleanup(){
        try{ delete window[callbackName]; }catch{}
        if(script.parentNode) script.parentNode.removeChild(script);
      }

      window[callbackName] = (resp)=>{
        settled = true;
        cleanup();
        resolve(gvizResponseToAoa(resp));
      };

      script.onerror = ()=>{
        cleanup();
        reject(new Error("\uAD6C\uAE00 \uC2DC\uD2B8 \uB370\uC774\uD130\uB97C \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4."));
      };

            setTimeout(()=>{
        if(settled) return;
        cleanup();
        reject(new Error("\uAD6C\uAE00 \uC2DC\uD2B8 \uC751\uB2F5 \uC2DC\uAC04\uC774 \uCD08\uACFC\uB418\uC5C8\uC2B5\uB2C8\uB2E4."));
      }, 12000);

      script.src = queryUrl;
      document.head.appendChild(script);
    });
  }

  function requestTextByXhr(url){
    return new Promise((resolve, reject)=>{
      try{
        const xhr = new XMLHttpRequest();
        xhr.open("GET", url, true);
        xhr.timeout = 12000;
        xhr.onload = ()=>{
          if((xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && xhr.responseText)){
            resolve(xhr.responseText || "");
            return;
          }
          reject(new Error(`HTTP ${xhr.status}`));
        };
        xhr.onerror = ()=>reject(new Error("XHR network error"));
        xhr.ontimeout = ()=>reject(new Error("XHR timeout"));
        xhr.send();
      }catch(err){
        reject(err);
      }
    });
  }
  async function fetchRemoteSheetTables(source){
    if(source.kind === "gviz"){
      const aoa = await fetchGvizAoa(source);
      return [{ name:"auto-sync", aoa }];
    }

    let text = "";
    try{
      const res = await fetch(source.url, { cache:"no-store" });
      if(!res.ok){
        if(res.status === 401 || res.status === 403){
          throw new Error("시트 접근 권한이 없습니다. 링크 공개 권한(보기) 또는 웹 게시 설정을 확인해주세요.");
        }
        throw new Error(`시트 응답 오류: HTTP ${res.status}`);
      }
      text = await res.text();
    }catch(err){
      const msg = err && err.message ? err.message : String(err);
      if(/Failed to fetch|NetworkError|Load failed/i.test(msg)){
        try{
          text = await requestTextByXhr(source.url);
        }catch(_xhrErr){
          throw new Error("시트 연결에 실패했습니다. 시트 공유를 '링크가 있는 모든 사용자(보기)'로 설정하거나, '웹에 게시'한 CSV 링크를 사용해주세요.");
        }
      }else{
        throw err;
      }
    }

    const delimiter = detectDelimiter(text);
    const aoa = parseDelimitedText(text, delimiter);
    return [{ name:"auto-sync", aoa }];
  }


  function cleanupAutoSyncedSets(){
    if(!db || typeof db !== "object") return;
    Object.keys(db).forEach(name=>{
      const user = db[name];
      if(!user || !Array.isArray(user.history)) return;
      user.history = user.history.filter(set=>!(set && set.__sheetAutoSynced === true));
      if(user.history.length === 0){
        delete db[name];
      }
    });
  }

  function tagRecordsForAutoSync(records){
    records.forEach(record=>{
      if(!record || !record.set) return;
      record.set.__sheetAutoSynced = true;
    });
    return records;
  }

  function buildAutoSyncSignature(records){
    const normalized = (Array.isArray(records) ? records : []).map(record=>{
      const coupons = Array.isArray(record && record.set && record.set.coupons)
        ? record.set.coupons.map(c=>({ b: !!(c && c.bought), m: normalizeCellText(c && c.memo) }))
        : [];
      return {
        n: normalizeCellText(record && record.name),
        u: normalizeCellText(record && record.userMemo),
        c: coupons
      };
    });
    return JSON.stringify(normalized);
  }
  async function runAutoSyncOnce(options={}){
    if(!window.rinaCloud?.canImportCustomers()) return { skipped:true, reason:"permission" };
    if(ui.autoSyncBusy) return { skipped:true, reason:"busy" };
    const config = readAutoSyncConfig();
    if(!config.enabled || !config.url) return { skipped:true, reason:"disabled" };

    ui.autoSyncBusy = true;
    setImportBusy(true);
    const silent = !!options.silent;
    const progress = silent ? null : window.rinaCloud.beginImportProgress("시트 연결 중");

    try{
      await window.rinaCloud.requireCustomerImportAccess();
      const source = resolveAutoSyncSource(config.url);
      if(!source) throw new Error("\uC790\uB3D9 \uB3D9\uAE30\uD654 URL \uD615\uC2DD\uC744 \uD655\uC778\uD574\uC8FC\uC138\uC694.");

      const sheetTables = await fetchRemoteSheetTables(source);
      let records = [];
      progress?.update("시트 분석 중", 0, sheetTables.length);
      for(const [index, table] of sheetTables.entries()){
        if(progress) await progress.paint();
        records = records.concat(extractRecordsFromSheet(table.aoa, table.name));
        progress?.update("시트 분석 중", index + 1, sheetTables.length);
      }

      if(records.length === 0){
        throw new Error("\uC778\uC2DD\uB41C \uC720\uC800/\uCFE0\uD3F0 \uBE14\uB85D\uC774 \uC5C6\uC2B5\uB2C8\uB2E4.");
      }

      const signature = buildAutoSyncSignature(records);
      if(!options.force && ui.autoSyncLastSignature && signature === ui.autoSyncLastSignature){
        if(!silent) setImportStatus("\uC790\uB3D9 \uB3D9\uAE30\uD654: \uBCC0\uACBD \uC5C6\uC74C", false);
        return { skipped:true, reason:"unchanged" };
      }

      if(window.rinaCloud){
        const users = Object.values(db);
        progress?.update("기존 유저 확인 중", 0, users.length);
        for(const [index, user] of users.entries()){
          await window.rinaCloud.hydrate(user);
          progress?.update("기존 유저 확인 중", index + 1, users.length);
        }
      }
      progress?.update("저장 준비 중");
      if(progress) await progress.paint();
      await window.rinaCloud.requireCustomerImportAccess();
      cleanupAutoSyncedSets();
      const applied = applyImportRecords(tagRecordsForAutoSync(records));
      if(window.rinaCloud && !await window.rinaCloud.flush(progress?.update)) throw new Error("데이터를 저장하지 못했습니다.");
      ui.autoSyncLastSignature = signature;
      if(progress) await progress.paint();
      renderAfterImport(applied.users);

      if(!silent){
        await progress.close();
        await window.rinaCloud.confirmImportCompletion(`시트 동기화 완료\n- 총 쿠폰 셋: ${applied.setCount}개\n- 유저: ${applied.users.length}명`);
        setImportStatus(`\uC790\uB3D9 \uB3D9\uAE30\uD654 \uC644\uB8CC: ${applied.users.length}\uBA85 / ${applied.setCount}\uC138\uD2B8`, false);
      }
      return { applied };
    }catch(err){
      if(await window.rinaCloud.reloadStoppedImport(err)) return { skipped:true, reason:"stopped" };
      if(!silent){
        await progress.close();
        setImportStatus("\uC790\uB3D9 \uB3D9\uAE30\uD654 \uC2E4\uD328: \uB9C1\uD06C/\uACF5\uAC1C \uC124\uC815 \uD655\uC778", true);
        await showCustomAlert("\uC790\uB3D9 \uB3D9\uAE30\uD654 \uC911 \uC624\uB958\uAC00 \uBC1C\uC0DD\uD588\uC2B5\uB2C8\uB2E4.\n" + (err && err.message ? err.message : err));
      }else{
        setImportStatus("\uC790\uB3D9 \uB3D9\uAE30\uD654 \uC2E4\uD328: \uB9C1\uD06C/\uACF5\uAC1C \uC124\uC815 \uD655\uC778", true, true);
      }
      return { error:err };
    }finally{
      if(progress) await progress.finish();
      ui.autoSyncBusy = false;
      setImportBusy(false);
    }
  }

  function restartAutoSyncLoop(){
    clearAutoSyncTimer();
    const config = readAutoSyncConfig();
    if(!config.enabled || !config.url) return;
    ui.autoSyncTimer = setInterval(()=>{
      runAutoSyncOnce({ silent:true });
    }, clampAutoSyncInterval(config.intervalMs));
  }

  async function openAutoSyncSetup(){
    if(!window.rinaCloud?.canImportCustomers()) return;
    const current = readAutoSyncConfig();
    const urlInput = await showCustomPrompt(
      "\uC790\uB3D9 \uB3D9\uAE30\uD654\uC6A9 \uAD6C\uAE00 \uC2DC\uD2B8 URL \uB610\uB294 CSV URL\uC744 \uC785\uB825\uD574\uC8FC\uC138\uC694.\n\uBE44\uC6CC\uB450\uACE0 \uD655\uC778\uD558\uBA74 \uC790\uB3D9 \uB3D9\uAE30\uD654\uAC00 \uD574\uC81C\uB429\uB2C8\uB2E4.",
      current.url || ""
    );
    if(urlInput === null) return;

    const url = normalizeCellText(urlInput);
    if(!url){
      writeAutoSyncConfig({ enabled:false, url:"", intervalMs:current.intervalMs });
      clearAutoSyncTimer();
      ui.autoSyncLastSignature = "";
      setImportStatus("\uC790\uB3D9 \uB3D9\uAE30\uD654\uAC00 \uD574\uC81C\uB418\uC5C8\uC2B5\uB2C8\uB2E4.", false);
      return;
    }

    const secInput = await showCustomPrompt(
      "\uC790\uB3D9 \uB3D9\uAE30\uD654 \uC8FC\uAE30\uB97C \uCD08 \uB2E8\uC704\uB85C \uC785\uB825\uD574\uC8FC\uC138\uC694. (15~600\uCD08)",
      String(Math.round((current.intervalMs || AUTO_SYNC_DEFAULT_INTERVAL_MS) / 1000))
    );
    if(secInput === null) return;

    let sec = parseInt(secInput, 10);
    if(Number.isNaN(sec)) sec = Math.round(AUTO_SYNC_DEFAULT_INTERVAL_MS / 1000);
    sec = Math.max(15, Math.min(600, sec));

    const saved = writeAutoSyncConfig({
      enabled:true,
      url,
      intervalMs:sec * 1000
    });

    ui.autoSyncLastSignature = "";
    restartAutoSyncLoop();
    setImportStatus(`\uC790\uB3D9 \uB3D9\uAE30\uD654 \uC124\uC815 \uC644\uB8CC: ${Math.round(saved.intervalMs/1000)}\uCD08 \uC8FC\uAE30`, false);
    await runAutoSyncOnce({ force:true, silent:false });
  }

  function startAutoSyncOnBoot(){
    // Hosted mode syncs only after the operator explicitly opens the sheet settings.
    if(document.getElementById("cloudGate")) return;
    restartAutoSyncLoop();
    const config = readAutoSyncConfig();
    if(config.enabled && config.url){
      runAutoSyncOnce({ silent:true });
    }
  }
  function ensureSheetJSLibrary(){
    if(window.XLSX) return Promise.resolve(window.XLSX);
    if(sheetJSImportLoader) return sheetJSImportLoader;
    sheetJSImportLoader = new Promise((resolve, reject)=>{
      const script = document.createElement("script");
      script.src = SHEETJS_CDN;
      script.async = true;
      const fail = message => {
        sheetJSImportLoader = null;
        script.remove();
        reject(new Error(message));
      };
      script.onload = ()=>{
        if(window.XLSX) resolve(window.XLSX);
        else fail("XLSX library not found after load");
      };
      script.onerror = ()=>fail("Failed to load XLSX library");
      document.head.appendChild(script);
    });
    return sheetJSImportLoader;
  }

  window.rinaSheetLibrary = ensureSheetJSLibrary;

  async function chooseTargetSheets(sheetNames){
    if(!Array.isArray(sheetNames) || sheetNames.length === 0) return [];
    if(sheetNames.length === 1) return [sheetNames[0]];

    const list = sheetNames.map((name, idx)=>`${idx+1}. ${name}`).join("\n");
    const raw = await showCustomPrompt(
      "\uBD88\uB7EC\uC62C \uC2DC\uD2B8 \uBC88\uD638\uB97C \uC785\uB825\uD558\uC138\uC694.\n0 \uC785\uB825 \uC2DC \uC804\uCCB4 \uC2DC\uD2B8 \uBD88\uB7EC\uC635\uB2C8\uB2E4.\n(\uC608: 1 \uB610\uB294 1,3)\n\n" + list,
      "1"
    );
    if(raw === null) return null;

    const input = raw.trim();
    if(!input) return [sheetNames[0]];
    if(input === "0" || /^all$/i.test(input)) return sheetNames.slice();

    const picked = [];
    input.split(/[,\s]+/).forEach(token=>{
      const num = parseInt(token, 10);
      if(Number.isNaN(num)) return;
      if(num < 1 || num > sheetNames.length) return;
      const nm = sheetNames[num-1];
      if(!picked.includes(nm)) picked.push(nm);
    });

    if(picked.length === 0){
      await showCustomAlert("\uC720\uD6A8\uD55C \uC2DC\uD2B8 \uBC88\uD638\uAC00 \uC5C6\uC5B4 \uC791\uC5C5\uC744 \uCDE8\uC18C\uD588\uC2B5\uB2C8\uB2E4.");
      return null;
    }
    return picked;
  }

  function getCouponBlockSignal(aoa, rowIdx, colStart){
    let explicit = 0;
    const perRow = [0, 0];
    for(let rr=0; rr<COUPON_GRID_ROWS; rr++){
      for(let cc=0; cc<COUPON_GRID_COLS; cc++){
        const token = parseCheckboxToken(getSheetCell(aoa, rowIdx + rr, colStart + cc));
        if(token !== null){
          explicit++;
          perRow[rr]++;
        }
      }
    }
    return {
      explicit,
      perRow,
      isFullBooleanBlock:
        explicit === (COUPON_GRID_COLS * COUPON_GRID_ROWS) &&
        perRow[0] === COUPON_GRID_COLS &&
        perRow[1] === COUPON_GRID_COLS
    };
  }

  function findCouponBlockStarts(aoa, rowIdx, maxColCount){
    const lastStart = maxColCount - COUPON_GRID_COLS;
    if(lastStart < 1) return [];

    const candidates = [];
    for(let c=1; c<=lastStart; c++){
      const signal = getCouponBlockSignal(aoa, rowIdx, c);
      if(signal.explicit === 0) continue;
      candidates.push({ col:c, signal });
    }
    if(candidates.length === 0) return [];

    // 1순위: 2x5 전체가 boolean으로 채워진 정식 체크박스 블록
    let pool = candidates.filter(item=>item.signal.isFullBooleanBlock);

    // 2순위: 정식 블록이 하나도 없을 때만 완화 규칙 사용
    if(pool.length === 0){
      pool = candidates.filter(item=>
        item.signal.explicit >= 6 &&
        item.signal.perRow[0] >= 3 &&
        item.signal.perRow[1] >= 3
      );
    }
    if(pool.length === 0) return [];

    // 점수(명시적 boolean 수) 우선 + 겹치는 창 제거
    pool.sort((a,b)=> (b.signal.explicit - a.signal.explicit) || (a.col - b.col));
    const selected = [];
    pool.forEach(item=>{
      const start = item.col;
      const end = start + COUPON_GRID_COLS - 1;
      const overlaps = selected.some(sel=> !(end < sel.start || start > sel.end));
      if(!overlaps){
        selected.push({ start, end, score:item.signal.explicit });
      }
    });

    selected.sort((a,b)=>a.start - b.start);
    return selected.map(sel=>sel.start);
  }

  function readMemoCell(aoa, rowIdx, colIdx){
    const raw = getSheetCell(aoa, rowIdx, colIdx);
    if(parseCheckboxToken(raw) !== null) return "";
    return normalizeCellText(raw);
  }

  function createSetFromBlock(aoa, rowIdx, colStart){
    const set = (typeof createEmptySet === "function")
      ? createEmptySet()
      : {
          coupons:Array.from({length:10}, ()=>({bought:false, memo:""})),
          collapsed:false,
          createdAt:new Date().toISOString(),
          editing:false
        };

    // 시트 구조:
    // rowIdx      : #1~#5 체크
    // rowIdx + 1  : #6~#10 체크
    // rowIdx + 2  : #1~#5 메모
    // rowIdx + 3  : #6~#10 메모
    for(let cc=0; cc<COUPON_GRID_COLS; cc++){
      const topToken = parseCheckboxToken(getSheetCell(aoa, rowIdx, colStart + cc));
      const bottomToken = parseCheckboxToken(getSheetCell(aoa, rowIdx + 1, colStart + cc));
      const topIdx = cc;
      const bottomIdx = cc + COUPON_GRID_COLS;
      if(set.coupons[topIdx]){
        if(typeof setCouponChecked === "function") setCouponChecked(set.coupons[topIdx], topToken === 1);
        else set.coupons[topIdx].bought = topToken === 1;
        set.coupons[topIdx].memo = readMemoCell(aoa, rowIdx + 2, colStart + cc);
      }
      if(set.coupons[bottomIdx]){
        if(typeof setCouponChecked === "function") setCouponChecked(set.coupons[bottomIdx], bottomToken === 1);
        else set.coupons[bottomIdx].bought = bottomToken === 1;
        set.coupons[bottomIdx].memo = readMemoCell(aoa, rowIdx + 3, colStart + cc);
      }
    }
    set.editing = false;
    set.collapsed = false;
    set.createdAt = new Date().toISOString();
    return set;
  }

  function extractRecordsFromSheet(aoa, sheetName){
    if(!Array.isArray(aoa) || aoa.length === 0) return [];
    const maxColCount = aoa.reduce((max, row)=>Math.max(max, Array.isArray(row) ? row.length : 0), 0);
    const records = [];

    for(let r=0; r<aoa.length - 1; r++){
      const rawName = getSheetCell(aoa, r, 0);
      const userName = normalizeUserName(rawName);
      if(!userName) continue;

      const blockStarts = findCouponBlockStarts(aoa, r, maxColCount);
      if(blockStarts.length === 0) continue;

      blockStarts.forEach((startCol, blockOrder)=>{
        const set = createSetFromBlock(aoa, r, startCol);
        const userMemo = normalizeCellText(getSheetCell(aoa, r + 1, 0));
        records.push({
          name:userName,
          set,
          userMemo,
          source:{
            sheetName,
            row:r + 1,
            col:startCol + 1,
            blockOrder:blockOrder + 1
          }
        });
      });
    }

    return records;
  }

  async function readFileAsWorkbook(file, progress){
    const ext = ((file.name.split(".").pop() || "").toLowerCase());
    if(ext === "csv" || ext === "tsv" || ext === "txt"){
      const text = await window.rinaCloud.readImportFile(file, progress);
      progress.update("시트 데이터 읽는 중");
      await progress.paint();
      const delimiter = ext === "tsv" ? "\t" : detectDelimiter(text);
      const aoa = parseDelimitedText(text, delimiter);
      return [{ name:file.name, aoa }];
    }

    const XLSX = await ensureSheetJSLibrary();
    const buffer = await window.rinaCloud.readImportFile(file, progress, true);
    progress.update("엑셀 파일 분석 중");
    await progress.paint();
    const workbook = XLSX.read(buffer, { type:"array", raw:true });
    if(workbook.SheetNames.length > 1) await progress.close();
    const picked = await chooseTargetSheets(workbook.SheetNames || []);
    if(picked === null) return null;
    progress.show("시트 데이터 읽는 중");
    await progress.paint();

    return picked.map(sheetName=>{
      const ws = workbook.Sheets[sheetName];
      const aoa = XLSX.utils.sheet_to_json(ws, { header:1, raw:true, defval:"" });
      return { name:sheetName, aoa };
    });
  }

  function applyImportRecords(records){
    if(!Array.isArray(records) || records.length === 0){
      return { users:[], setCount:0 };
    }
    const touchedUsers = new Set();
    let setCount = 0;

    records.forEach(record=>{
      if(!record || !record.name || !record.set) return;
      if(typeof ensureUser === "function"){
        ensureUser(record.name);
      }else if(!db[record.name]){
        db[record.name] = { history:[], totalMemo:"" };
      }
      const user = db[record.name];
      if(!user) return;
      if(!Array.isArray(user.history)) user.history = [];

      user.history.push(record.set);
      if(typeof focusCouponSet === "function"){
        focusCouponSet(user, user.history.length - 1);
      }

      if(record.userMemo){
        const current = normalizeCellText(user.totalMemo);
        if(!current){
          user.totalMemo = record.userMemo;
        }else if(!current.includes(record.userMemo)){
          user.totalMemo = `${current}\n${record.userMemo}`;
        }
      }

      touchedUsers.add(record.name);
      setCount++;
    });

    if(typeof save === "function") save();
    return { users:Array.from(touchedUsers), setCount };
  }

  function applyImportedCouponViewState(){
    const body = document.body;
    const wrap = document.getElementById("wrap");
    const mainAdd = document.getElementById("mainAddUserArea");
    const header = document.getElementById("mainHeaderBanner");
    const hint = document.getElementById("mainHeaderHint");
    const cont = document.getElementById("userContainer");

    if(body){
      body.classList.remove("lock-scroll");
      body.classList.add("coupon-view-active");
    }
    if(wrap) wrap.classList.add("top-align");
    if(mainAdd) mainAdd.style.display = "none";

    const hasCouponView = !!(cont && cont.children.length > 0);
    if(cont){
      /* 데이터 불러오기 직후 발생하는 흰 박스 플래시 방지 */
      cont.classList.remove("slide-in", "coupon-live-refresh");
      if(hasCouponView) cont.classList.add("coupon-list-entry");
    }
    if(header){
      header.classList.toggle("header-back-enabled", hasCouponView);
    }
    if(hint){
      hint.style.display = hasCouponView ? "block" : "";
    }

    if(typeof updateMainHeaderBackState === "function"){
      updateMainHeaderBackState();
    }
  }

  function renderAfterImport(userNames){
    if(!Array.isArray(userNames) || userNames.length === 0) return;
    const input = document.getElementById("searchInput");
    if(input) input.value = "";

    if(userNames.length === 1 && typeof renderExactUser === "function"){
      renderExactUser(userNames[0], false, { openLatest:true });
      applyImportedCouponViewState();
      return;
    }

    if(typeof renderUsers === "function"){
      renderUsers("", false);
      applyImportedCouponViewState();
    }
  }

  async function importSheetFile(file, progress){
    const sheetTables = await readFileAsWorkbook(file, progress);
    if(sheetTables === null) return null;

    if (sheetTables.some(({ aoa }) => aoa[0]?.[1] === "Rina Vape Backup v1")) {
      const backup = Object.create(null);
      for (const { aoa } of sheetTables) {
        if (aoa[0]?.[1] !== "Rina Vape Backup v1") throw new Error("백업 시트 형식이 일치하지 않습니다.");
        for (const [, ...chunks] of aoa.slice(1)) {
          while (chunks.at(-1) === "") chunks.pop();
          if (!chunks.length || chunks.some(chunk => typeof chunk !== "string" || !chunk.startsWith("J:"))) {
            throw new Error("백업 데이터가 손상되었습니다.");
          }
          const [name, user] = JSON.parse(chunks.map(chunk => chunk.slice(2)).join(""));
          if (typeof name !== "string" || Object.hasOwn(backup, name)) throw new Error("백업 유저 이름을 확인해 주세요.");
          backup[name] = user;
        }
      }
      return window.rinaCloud.restoreBackup(backup, progress);
    }

    let records = [];
    progress.update("시트 분석 중", 0, sheetTables.length);
    for(const [index, table] of sheetTables.entries()){
      await progress.paint();
      records = records.concat(extractRecordsFromSheet(table.aoa, table.name));
      progress.update("시트 분석 중", index + 1, sheetTables.length);
    }

    if(records.length === 0){
      await progress.close();
      await showCustomAlert("\uC778\uC2DD\uB41C \uC720\uC800/\uCFE0\uD3F0 \uBE14\uB85D\uC774 \uC5C6\uC2B5\uB2C8\uB2E4.\nA\uC5F4 \uC720\uC800\uBA85 + B~F \uCCB4\uD06C 2\uD589 \uAD6C\uC870\uB97C \uD655\uC778\uD574\uC8FC\uC138\uC694.");
        setImportStatus("\uC5F0\uB3D9 \uC2E4\uD328: \uD30C\uC77C \uAD6C\uC870/\uB124\uD2B8\uC6CC\uD06C \uD655\uC778 \uD544\uC694", true);
      return null;
    }

    const existingUsers = [...new Set(records.map(record => record.name))].filter(name => db[name]);
    progress.update("기존 유저 확인 중", 0, existingUsers.length);
    for(const [index, name] of existingUsers.entries()){
      await window.rinaCloud.hydrate(db[name]);
      progress.update("기존 유저 확인 중", index + 1, existingUsers.length);
    }
    progress.update("저장 준비 중");
    await progress.paint();
    await window.rinaCloud.requireCustomerImportAccess();
    const applied = applyImportRecords(records);
    if(!await window.rinaCloud.flush(progress.update)) throw new Error("데이터를 저장하지 못했습니다.");
    await progress.paint();
    renderAfterImport(applied.users);
    await progress.close();

    const summary = `\uC2DC\uD2B8 \uC5F0\uB3D9 \uC644\uB8CC\n- \uCD1D \uCFE0\uD3F0 \uC14B: ${applied.setCount}\uAC1C\n- \uC720\uC800: ${applied.users.length}\uBA85`;
    await window.rinaCloud.confirmImportCompletion(summary);
    setImportStatus(`\uC5F0\uB3D9 \uC644\uB8CC: ${applied.users.length}\uBA85 / ${applied.setCount}\uC138\uD2B8`);
    return applied;
  }

  function attachImportUI(){
    if(document.getElementById("sheetImportArea")) return;
    const importSlot = document.getElementById("cloudSheetImportSlot");
    if(!importSlot) return;

    const area = document.createElement("div");
    area.id = "sheetImportArea";
    area.className = "sheet-import-area";

    const button = document.createElement("button");
    button.type = "button";
    button.id = "sheetImportBtn";
    button.className = "cloud-side-action";
    button.textContent = "파일 백업 데이터";

    const input = document.createElement("input");
    input.type = "file";
    input.id = "sheetImportInput";
    input.accept = SHEET_IMPORT_ACCEPT;
    input.hidden = true;

    const meta = document.createElement("div");
    meta.id = "sheetImportMeta";
    meta.className = "sheet-import-meta";
    meta.textContent = DEFAULT_STATUS_TEXT;
    meta.style.display = "none";

    area.appendChild(button);
    area.appendChild(input);
    area.appendChild(meta);

    importSlot.appendChild(area);

    ui.area = area;
    ui.btn = button;
    ui.input = input;
    ui.meta = meta;

    button.addEventListener("click", async ()=>{
      if(!window.rinaCloud?.canImportCustomers()) return;
      document.getElementById("cloudSideMenu").close();
      const compatibleExtensions = SHEET_IMPORT_ACCEPT
        .split(",")
        .map(ext=>ext.trim())
        .filter(Boolean)
        .join(", ");
      const shouldImport = await showCustomConfirm("\uB370\uC774\uD130\uB97C \uBD88\uB7EC\uC624\uC2DC\uACA0\uC2B5\uB2C8\uAE4C?\n[" + compatibleExtensions + " \uB4F1\uC73C\uB85C \uBD88\uB7EC\uC62C \uC218 \uC788\uC2B5\uB2C8\uB2E4.]", { dismissible:true });
      if(shouldImport === null){
        document.getElementById("cloudMenuToggle").focus({ preventScroll:true });
        return;
      }
      if(shouldImport){
        if(ui.input) ui.input.click();
        return;
      }

      const openSyncSetup = await showCustomConfirm("\uC790\uB3D9 \uB3D9\uAE30\uD654 \uC124\uC815\uC744 \uC5F4\uC5B4\uBCFC\uAE4C\uC694?");
      if(!openSyncSetup) return;
      await openAutoSyncSetup();
    });

    input.addEventListener("change", async ()=>{
      const file = input.files && input.files[0];
      if(!file || !window.rinaCloud?.canImportCustomers()){
        input.value = "";
        return;
      }
      setImportBusy(true);
      setImportStatus(`\uBD88\uB7EC\uC624\uB294 \uC911: ${file.name}`, false, true);
      const progress = window.rinaCloud.beginImportProgress("파일 읽는 중");
      try{
        await importSheetFile(file, progress);
      }catch(err){
        if(await window.rinaCloud.reloadStoppedImport(err)) return;
        await progress.close();
        console.error(err);
        await showCustomAlert("\uC2DC\uD2B8 \uC5F0\uB3D9 \uC911 \uC624\uB958\uAC00 \uBC1C\uC0DD\uD588\uC2B5\uB2C8\uB2E4.\n" + (err && err.message ? err.message : err));
        setImportStatus("\uC5F0\uB3D9 \uC2E4\uD328: \uD30C\uC77C \uAD6C\uC870/\uB124\uD2B8\uC6CC\uD06C \uD655\uC778 \uD544\uC694", true);
      }finally{
        await progress.finish();
        input.value = "";
        setImportBusy(false);
      }
    });

    startAutoSyncOnBoot();
  }

  document.addEventListener("DOMContentLoaded", attachImportUI);
})();
