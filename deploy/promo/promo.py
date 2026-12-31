"""날씨톡톡 오늘 날씨 글을 Threads·X에 올린다. 표준 라이브러리만 쓴다.

python promo.py            미리보기(글만 출력, 아무것도 올리지 않음)
python promo.py --post     Threads·X에 게시(같은 날 이미 올린 곳은 건너뜀)
python promo.py x-login    X 최초 로그인(PKCE). 받은 토큰은 상태 파일에만 저장

종료 코드: 0 성공·건너뜀, 2 설정 누락, 3 날씨 응답 실패·낡음·글 길이 초과, 4 게시·토큰 갱신 실패.
토큰은 환경 변수나 .env로만 받고 출력하지 않는다. 갱신된 토큰은 상태 파일(state.json)에 저장한다.
"""

import base64
import hashlib
import json
import os
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
KST = timezone(timedelta(hours=9))
SENSITIVITIES = ("HEAT_SENSITIVE", "NORMAL", "COLD_SENSITIVE")
GROUP_LABEL = {"HEAT_SENSITIVE": "더위 탐", "NORMAL": "보통", "COLD_SENSITIVE": "추위 탐"}
# 앱 app/src/feeling/labels.ts 의 대체 문구와 같게 둔다.
TEMPERATURE_LABEL = {
    "VERY_COLD": "매우 추움", "COLD": "추움", "SLIGHTLY_COLD": "조금 추움", "JUST_RIGHT": "딱 좋음",
    "SLIGHTLY_HOT": "조금 더움", "HOT": "더움", "VERY_HOT": "매우 더움",
}
WEEKDAY = "월화수목금토일"
MAX_OBSERVATION_AGE = timedelta(hours=3)
X_MAX_WEIGHT = 280
THREADS_MAX_CHARS = 500
THREADS_REFRESH_EVERY = timedelta(days=7)  # 장기 토큰 60일. 발급 24시간 뒤부터 갱신 가능
THREADS_API = "https://graph.threads.com/v1.0"
X_API = "https://api.x.com/2"


class PromoError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


# ── 설정·상태 ──────────────────────────────────────────────────────────────────

def load_env(path):
    """KEY=값 형식 .env를 읽는다. 이미 있는 환경 변수가 이긴다."""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip())


def env(name, default=""):
    return os.environ.get(name, default).strip()


def require(*names):
    missing = [n for n in names if not env(n)]
    if missing:
        raise PromoError(2, "설정이 비었습니다: " + ", ".join(missing))


def state_path():
    return env("PROMO_STATE_FILE") or os.path.join(HERE, "state.json")


def load_state():
    try:
        with open(state_path(), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def save_state(state):
    # 토큰이 든 파일이라 반쯤 쓴 채로 남지 않게 임시 파일을 바꿔 끼운다.
    path = state_path()
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


# ── HTTP ───────────────────────────────────────────────────────────────────────

def http(method, url, data=None, headers=None, json_body=None, code=4):
    """요청을 보내고 JSON을 돌려준다. 실패하면 PromoError. 오류 메시지에 URL·토큰을 넣지 않는다."""
    headers = dict(headers or {})
    body = None
    if json_body is not None:
        body = json.dumps(json_body).encode()
        headers["Content-Type"] = "application/json"
    elif data is not None:
        body = urllib.parse.urlencode(data).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    headers.setdefault("User-Agent", "weathertalk-promo")
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    host = urllib.parse.urlsplit(url).netloc
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            return json.loads(res.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:300]
        raise PromoError(code, f"{host} 응답 {e.code}: {detail}") from None
    except (urllib.error.URLError, TimeoutError, ValueError) as e:
        raise PromoError(code, f"{host} 요청 실패: {type(e).__name__}") from None


# ── 날씨 → 글 ──────────────────────────────────────────────────────────────────

def fetch_homes(base_url, neighborhood_id):
    """체질마다 비회원 홈을 읽는다(GET만). 옷차림이 체질별로 달라 세 번 부른다."""
    homes = {}
    for s in SENSITIVITIES:
        query = urllib.parse.urlencode({"neighborhoodId": neighborhood_id, "temperatureSensitivity": s})
        homes[s] = http("GET", f"{base_url}/api/v1/home?{query}", code=3)
    return homes


def parse_time(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _ok(section, name):
    if not section or section.get("status") != "OK" or not section.get("data"):
        raise PromoError(3, f"{name} 응답이 없습니다(status={section and section.get('status')})")
    return section["data"]


def build_post(homes, now):
    """홈 응답으로 글을 만든다. 값이 비었거나 낡았으면 PromoError(3)."""
    base = homes["NORMAL"]
    place = base["neighborhood"]
    current = _ok(base.get("currentWeather"), "현재 날씨")
    observed = parse_time(current["observedAt"])
    if current.get("weatherFreshness") != "FRESH" or now - observed > MAX_OBSERVATION_AGE:
        raise PromoError(3, f"현재 날씨가 낡았습니다(관측 {current['observedAt']}, {current.get('weatherFreshness')})")
    if current.get("temperature") is None or current.get("feelsLike") is None:
        raise PromoError(3, "현재 기온·체감 온도가 비었습니다")

    today = now.astimezone(KST).date().isoformat()
    days = _ok(base.get("dailyForecast"), "일별 예보")["days"]
    day = next((d for d in days if d["date"] == today), None)
    if not day or day.get("minTemperature") is None or day.get("maxTemperature") is None:
        raise PromoError(3, f"오늘({today}) 최저·최고 기온이 없습니다")

    feelings = _ok(base.get("sensitivityFeelings"), "체질별 체감")
    tags = {g["temperatureSensitivity"]: g.get("temperatureTag") for g in feelings["groups"]}
    rows = []
    for s in SENSITIVITIES:
        tag = tags.get(s)
        outfit = _ok(homes[s].get("outfit"), "옷차림")["outfit"]
        wear = (outfit.get("outer") or outfit.get("top") or [None])[0]
        if tag not in TEMPERATURE_LABEL or not wear:
            raise PromoError(3, f"{GROUP_LABEL[s]} 체감·옷차림이 비었습니다")
        rows.append((s, TEMPERATURE_LABEL[tag], wear))

    local = observed.astimezone(KST)
    issued = parse_time(day["issuedAt"]).astimezone(KST)
    rain = max(p for p in (day.get("amPrecipitationProbability"), day.get("pmPrecipitationProbability"), 0)
               if p is not None)
    wears = {s: wear for s, _, wear in rows}
    heat, cold = wears["HEAT_SENSITIVE"], wears["COLD_SENSITIVE"]
    city = place["sidoName"][:2]
    # 첫 줄은 옷차림 결론. 날짜·기온은 그 아래.
    if len(set(wears.values())) == 1:
        headline = f"오늘 {city}, 추위 타는 사람도 더위 타는 사람도 {cold}"
    elif heat != cold:
        headline = f"오늘 {city}, 추위 타면 {cold}, 더위 타면 {heat}"
    else:
        headline = f"오늘 {city}, 체질마다 옷차림이 달라요"
    lines = [
        headline,
        "",
        f"{local:%m/%d}({WEEKDAY[local.weekday()]}) {place['eupmyeondongName']} "
        f"{current['temperature']:.1f}°, 체감 {round(current['feelsLike']) + 0}°",
        f"오늘 {day['minTemperature']:.0f}°~{day['maxTemperature']:.0f}°" + (f" · 강수 {rain}%" if rain >= 30 else ""),
    ]
    # 둘째 묶음은 첫 줄에 없는 것만. 체질별 세 줄을 다 쓰면 X 글자 수를 넘는다.
    if len(set(wears.values())) == 1:
        if len({label for _, label, _ in rows}) == 1:
            lines.append(f"체감은 모두 {rows[0][1]}")
        else:
            lines.append("체감: " + " · ".join(f"{GROUP_LABEL[s]} {label}" for s, label, _ in rows))
    elif heat != cold:
        lines.append(f"보통이면 {wears['NORMAL']}")
    else:
        lines.append(" · ".join(f"{GROUP_LABEL[s]} {wear}" for s, _, wear in rows))
    lines.append("")
    promo_line = None
    # 같은 홍보 문장을 매일 반복하지 않게 월·목에만 붙인다.
    if local.weekday() in (0, 3):
        # 개인 보정은 체감 기록 5건부터라 "쓸수록"보다 조건을 밝힌다(과장 금지).
        status = "" if env("PROMO_LAUNCHED") == "1" else "출시 준비 중: "
        promo_line = f"{status}체감 기록 5건부터 내게 맞춰지는 날씨앱 날씨톡톡"
        lines.append(promo_line)
    lines.append(f"자료: 기상청 관측·예보({issued:%H}시) / 체감·옷차림은 날씨톡톡 계산")
    text = "\n".join(lines)
    # 옷 이름·동네 이름이 긴 날은 홍보 문장을 빼고 날씨를 남긴다.
    if promo_line and x_weight(text) > X_MAX_WEIGHT:
        lines.remove(promo_line)
        text = "\n".join(lines)
    check_length(text)
    return text


def x_weight(text):
    """X 글자 수(twitter-text v3): 아래 범위는 1, 나머지(한글·이모지 등)는 2."""
    light = ((0, 4351), (8192, 8205), (8208, 8223), (8242, 8247))
    return sum(1 if any(a <= ord(c) <= b for a, b in light) else 2 for c in text)


def check_length(text):
    if x_weight(text) > X_MAX_WEIGHT or len(text) > THREADS_MAX_CHARS:
        raise PromoError(3, f"글이 깁니다(X 가중치 {x_weight(text)}/{X_MAX_WEIGHT}, {len(text)}자)")


# ── Threads ────────────────────────────────────────────────────────────────────

def threads_token(state, now):
    """상태 파일의 토큰(없으면 환경 변수)을 쓰고, 7일마다 장기 토큰을 갱신해 저장한다."""
    saved = state.get("threads", {})
    token = saved.get("access_token") or env("THREADS_ACCESS_TOKEN")
    if not token:
        raise PromoError(2, "설정이 비었습니다: THREADS_ACCESS_TOKEN")
    refreshed = saved.get("refreshed_at")
    if refreshed is None:
        # 처음 넣은 토큰은 방금 발급한 것으로 본다(발급 24시간 안에는 갱신이 안 된다).
        state["threads"] = {"access_token": token, "refreshed_at": now.isoformat()}
        save_state(state)
    elif now - parse_time(refreshed) >= THREADS_REFRESH_EVERY:
        query = urllib.parse.urlencode({"grant_type": "th_refresh_token", "access_token": token})
        res = http("GET", f"https://graph.threads.com/refresh_access_token?{query}")
        token = res["access_token"]
        state["threads"] = {"access_token": token, "refreshed_at": now.isoformat()}
        save_state(state)
    return token


def post_threads(token, text):
    created = http("POST", f"{THREADS_API}/me/threads",
                   data={"media_type": "TEXT", "text": text, "access_token": token})
    time.sleep(int(env("THREADS_PUBLISH_WAIT", "30")))  # 문서 권장: 컨테이너 처리 대기
    published = http("POST", f"{THREADS_API}/me/threads_publish",
                     data={"creation_id": created["id"], "access_token": token})
    return published["id"]


# ── X ──────────────────────────────────────────────────────────────────────────

def x_basic_auth():
    raw = f"{env('X_CLIENT_ID')}:{env('X_CLIENT_SECRET')}".encode()
    return {"Authorization": "Basic " + base64.b64encode(raw).decode()}


def x_token(state):
    """리프레시 토큰으로 접근 토큰(2시간)을 새로 받고, 바뀐 리프레시 토큰을 바로 저장한다."""
    require("X_CLIENT_ID", "X_CLIENT_SECRET")
    refresh = state.get("x", {}).get("refresh_token") or env("X_REFRESH_TOKEN")
    if not refresh:
        raise PromoError(2, "설정이 비었습니다: X_REFRESH_TOKEN (python promo.py x-login)")
    res = http("POST", f"{X_API}/oauth2/token", headers=x_basic_auth(),
               data={"grant_type": "refresh_token", "refresh_token": refresh})
    state["x"] = {"refresh_token": res.get("refresh_token", refresh)}
    save_state(state)
    return res["access_token"]


def post_x(token, text):
    res = http("POST", f"{X_API}/tweets", headers={"Authorization": f"Bearer {token}"}, json_body={"text": text})
    return res["data"]["id"]


def x_login(state):
    require("X_CLIENT_ID", "X_CLIENT_SECRET", "X_REDIRECT_URI")
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    nonce = secrets.token_urlsafe(16)
    url = "https://x.com/i/oauth2/authorize?" + urllib.parse.urlencode({
        "response_type": "code", "client_id": env("X_CLIENT_ID"), "redirect_uri": env("X_REDIRECT_URI"),
        "scope": "tweet.read tweet.write users.read offline.access", "state": nonce,
        "code_challenge": challenge, "code_challenge_method": "S256",
    })
    print("1) 브라우저에서 이 주소를 열어 홍보 계정으로 승인하세요:\n" + url)
    redirected = input("2) 승인 뒤 이동한 주소창의 전체 URL을 붙여 넣으세요: ").strip()
    params = urllib.parse.parse_qs(urllib.parse.urlsplit(redirected).query)
    if params.get("state", [""])[0] != nonce or "code" not in params:
        raise PromoError(2, "state가 다르거나 code가 없습니다. 처음부터 다시 하세요")
    res = http("POST", f"{X_API}/oauth2/token", headers=x_basic_auth(), data={
        "grant_type": "authorization_code", "code": params["code"][0],
        "redirect_uri": env("X_REDIRECT_URI"), "code_verifier": verifier,
    })
    if "refresh_token" not in res:
        raise PromoError(4, "리프레시 토큰이 오지 않았습니다. scope에 offline.access가 있는지 확인하세요")
    state["x"] = {"refresh_token": res["refresh_token"]}
    save_state(state)
    print(f"저장했습니다: {state_path()}")


# ── 실행 ───────────────────────────────────────────────────────────────────────

def run(argv, now=None):
    now = now or datetime.now(timezone.utc)
    state = load_state()
    if argv[:1] == ["x-login"]:
        x_login(state)
        return 0

    base_url = env("PROMO_API_BASE", "https://weather-talk.shop").rstrip("/")
    homes = fetch_homes(base_url, env("PROMO_NEIGHBORHOOD_ID", "1114055000"))
    try:
        text = build_post(homes, now)
    except (KeyError, TypeError, ValueError, AttributeError) as e:
        raise PromoError(3, f"날씨 응답 모양이 예상과 다릅니다: {type(e).__name__} {e}") from None
    print(text)
    print(f"\n[X 가중치 {x_weight(text)}/{X_MAX_WEIGHT}, {len(text)}자]")
    if "--post" not in argv:
        print("미리보기입니다. 올리려면 --post")
        return 0

    today = now.astimezone(KST).date().isoformat()
    posted = state.setdefault("posted", {})
    platforms = [p.strip() for p in env("PROMO_PLATFORMS", "threads,x").split(",") if p.strip()]
    for p in platforms:
        if p not in ("threads", "x"):
            raise PromoError(2, f"PROMO_PLATFORMS에 모르는 값: {p}")
    if "x" in platforms:
        require("X_CLIENT_ID", "X_CLIENT_SECRET")
        if not (state.get("x", {}).get("refresh_token") or env("X_REFRESH_TOKEN")):
            raise PromoError(2, "설정이 비었습니다: X_REFRESH_TOKEN (python promo.py x-login)")
    if "threads" in platforms and not (state.get("threads", {}).get("access_token") or env("THREADS_ACCESS_TOKEN")):
        raise PromoError(2, "설정이 비었습니다: THREADS_ACCESS_TOKEN")
    failed = False
    for p in platforms:
        if posted.get(p) == today:
            print(f"{p}: 오늘 이미 올렸습니다. 건너뜁니다")
            continue
        try:
            post_id = post_threads(threads_token(state, now), text) if p == "threads" else post_x(x_token(state), text)
        except PromoError as e:
            print(f"{p}: 실패 - {e}", file=sys.stderr)
            failed = True
            continue
        posted[p] = today
        save_state(state)
        print(f"{p}: 게시 완료 (id {post_id})")
    return 4 if failed else 0


def main():
    load_env(os.path.join(HERE, ".env"))
    try:
        return run(sys.argv[1:])
    except PromoError as e:
        print(f"중단: {e}", file=sys.stderr)
        return e.code


if __name__ == "__main__":
    sys.exit(main())
