# Rina Vape 웹앱 배포

기존 Rina Vape 화면을 GitHub Pages에서 제공하고, 유저·쿠폰은 Supabase에 저장합니다. 같은 앱 계정으로 여러 기기에서 접속할 수 있습니다.

## 1. Supabase

1. 기본 Supabase 프로젝트에는 DB 마이그레이션이 이미 적용되어 있습니다. 다른 새 프로젝트로 이전할 때는 `supabase/migrations/`의 SQL을 번호 순서대로 적용합니다.
2. Authentication에서 이메일/비밀번호 로그인을 켜고 첫 관리자 계정을 만듭니다. SQL Editor에서 확인된 관리자 계정의 ID를 `rina_private.account_admins(user_id)`에 추가합니다. 앱에서 회원가입을 제어하려면 Supabase Auth의 신규 가입 허용을 활성화한 상태에서 앱 사이드 메뉴의 **계정 관리** 토글을 사용합니다.
3. Connect 화면에서 프로젝트 URL과 `sb_publishable_`로 시작하는 브라우저용 키를 확인합니다.
4. Supabase **Authentication → URL Configuration**의 **Site URL**과 **Redirect URLs**에 GitHub Pages 운영 주소를 설정합니다. 현재 운영 주소는 `https://mhh980528-star.github.io/rina_vape/`입니다. 비밀번호 재설정 메일이 `localhost`로 이동한다면 이 설정을 확인한 뒤 새 메일을 요청합니다.

고객 데이터는 관리자와 승인 직원만 사용할 수 있습니다. 관리자는 전체 고객에 접근할 수 있으며 승인 직원은 자신이 등록했거나 배정받은 고객만 조회·수정할 수 있습니다. 개별 고객 삭제, 전체 초기화, 전체 백업은 관리자에게만 허용됩니다. 계정을 삭제해도 고객 데이터는 보관됩니다.

승인 직원은 운영자가 확인한 계정 UUID를 `rina_private.customer_staff`에 등록합니다. 기존 고객을 배정할 때는 `rina_private.customer_assignments`에 해당 직원과 고객 UUID를 등록합니다. 회원가입을 열어도 새 계정에 고객 데이터 권한은 부여되지 않습니다. 브라우저에는 공개 키만 설정합니다. 데이터베이스 비밀번호, access token, service role 키, 실제 고객 데이터는 저장소에 넣지 않습니다.

## 2. GitHub Pages

1. 이 묶음의 최상위 파일과 폴더를 저장소의 `main`에 올립니다.
2. Settings → Pages → Source를 GitHub Actions로 설정합니다.
3. 현재 프로젝트의 공개 키는 미리 설정되어 있습니다. 키를 교체하려면 Settings → Secrets and variables → Actions → Variables에 `RINA_SUPABASE_PUBLISHABLE_KEY`를 설정합니다. 기본 프로젝트 URL은 `https://klpefsgkruqglenqfgfh.supabase.co`입니다. 다른 프로젝트로 바꾸려면 `RINA_SUPABASE_URL`도 설정합니다.
4. Actions의 **Deploy Rina Vape**를 실행합니다. 성공한 배포에서 실제 페이지 주소를 확인합니다.

## 3. 데이터 이전과 모바일 사용

- 기존 CSV/XLSX는 **기존 데이터 불러오기**로 가져옵니다. 기존 브라우저 데이터의 JSON 백업이 있다면 로그인 후 **JSON 백업 가져오기**를 사용합니다. 같은 이름의 기존 유저는 건너뜁니다. 백업은 전체 유저를 이름으로 키 지정한 객체이며 각 유저에 `history` 배열과 선택적인 `totalMemo`가 들어갑니다.
- 처음 로그인할 때 유저 목록용 정보만 페이지 단위로 가져옵니다. 유저 목록은 50명씩 표시하고, 쿠폰 상세는 해당 유저 카드의 **쿠폰 불러오기**를 누를 때 가져옵니다. 수정 시 변경된 유저의 레코드를 저장합니다.
- 두 기기에서 같은 유저 데이터를 동시에 수정하면 저장 충돌을 감지합니다. 최신 저장본을 임의로 덮어쓰지 않습니다. 충돌 메시지가 표시되면 해당 화면의 변경 내용을 확인해 보존한 다음 최신 상태에서 다시 반영합니다.
- iPhone Safari의 공유 메뉴 → 홈 화면에 추가, Android Chrome의 메뉴 → 앱 설치 또는 홈 화면에 추가로 앱처럼 열 수 있습니다. 쿠폰 조회와 저장에는 인터넷 연결이 필요합니다.
