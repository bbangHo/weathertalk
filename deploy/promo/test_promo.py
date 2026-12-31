"""python -m unittest test_promo (deploy/promo 에서). 네트워크를 쓰지 않는다."""

import copy
import os
import tempfile
import unittest
from datetime import datetime, timezone
from unittest import mock

import promo

NOW = datetime(2026, 12, 30, 22, 30, tzinfo=timezone.utc)  # 12/31 07:30 KST


def home(tag="VERY_COLD", outer=("롱패딩",), place="명동"):
    return {
        "neighborhood": {"sidoName": "서울특별시", "eupmyeondongName": place},
        "currentWeather": {"status": "OK", "data": {
            "observedAt": "2026-12-30T22:00:00Z", "temperature": -1.24, "feelsLike": -0.02,
            "weatherFreshness": "FRESH"}},
        "dailyForecast": {"status": "OK", "data": {"days": [{
            "date": "2026-12-31", "minTemperature": -3.0, "maxTemperature": 2.0,
            "amPrecipitationProbability": 30, "pmPrecipitationProbability": 60,
            "issuedAt": "2026-12-30T20:00:00Z"}]}},
        "sensitivityFeelings": {"status": "OK", "data": {"groups": [
            {"temperatureSensitivity": s, "temperatureTag": tag} for s in promo.SENSITIVITIES]}},
        "outfit": {"status": "OK", "data": {"outfit": {"outer": list(outer), "top": ["니트"]}}},
    }


def homes(**kw):
    return {s: home(**kw) for s in promo.SENSITIVITIES}


class BuildPostTest(unittest.TestCase):

    def test_same_feeling_collapses_to_one_line(self):
        text = promo.build_post(homes(), NOW)
        self.assertIn("12/31(목) 명동 -1.2°, 체감 0°", text)
        self.assertIn("오늘 -3°~2° · 강수 60%", text)
        self.assertTrue(text.startswith("오늘 서울, 추위 타는 사람도 더위 타는 사람도 롱패딩\n"))
        self.assertIn("체감은 모두 매우 추움", text)
        self.assertIn("출시 준비 중", text)  # 12/31은 목요일
        self.assertIn("기상청", text)
        self.assertIn("날씨톡톡", text)
        self.assertNotIn("http", text)

    def test_longest_case_fits_x_limit(self):
        # 세 체질이 모두 다르고(긴 옷 이름 포함) 동네 이름이 긴 경우
        h = {s: home(outer=[o], place="종로1·2·3·4가동") for s, o in
             zip(promo.SENSITIVITIES, ("얇은 셔츠(필요 시)", "얇은 재킷", "두꺼운 패딩"))}
        h["NORMAL"]["sensitivityFeelings"]["data"]["groups"] = [
            {"temperatureSensitivity": "HEAT_SENSITIVE", "temperatureTag": "SLIGHTLY_HOT"},
            {"temperatureSensitivity": "NORMAL", "temperatureTag": "SLIGHTLY_COLD"},
            {"temperatureSensitivity": "COLD_SENSITIVE", "temperatureTag": "VERY_COLD"},
        ]
        text = promo.build_post(h, NOW)
        self.assertIn("보통이면 얇은 재킷", text)
        self.assertLessEqual(promo.x_weight(text), promo.X_MAX_WEIGHT)
        self.assertTrue(text.startswith("오늘 서울, 추위 타면 두꺼운 패딩, 더위 타면 얇은 셔츠(필요 시)\n"))

    def test_every_outfit_branch_fits_x_limit_with_long_names(self):
        short, long = "얇은 셔츠(필요 시)", "두꺼운 패딩"
        for wears in ((short, short, short), (short, long, long), (short, long, short)):
            h = {s: home(outer=[w], place="종로1·2·3·4가동") for s, w in zip(promo.SENSITIVITIES, wears)}
            h["NORMAL"]["sensitivityFeelings"]["data"]["groups"] = [
                {"temperatureSensitivity": s, "temperatureTag": tag}
                for s, tag in zip(promo.SENSITIVITIES, ("SLIGHTLY_HOT", "SLIGHTLY_COLD", "VERY_COLD"))]
            self.assertLessEqual(promo.x_weight(promo.build_post(h, NOW)), promo.X_MAX_WEIGHT)

    def test_promo_line_only_on_monday_and_thursday(self):
        h = homes()
        h["NORMAL"]["currentWeather"]["data"]["observedAt"] = "2026-12-31T22:00:00Z"  # 01/01 금
        h["NORMAL"]["dailyForecast"]["data"]["days"][0]["date"] = "2027-01-01"
        text = promo.build_post(h, datetime(2026, 12, 31, 22, 30, tzinfo=timezone.utc))
        self.assertNotIn("체감 기록 5건", text)
        with mock.patch.dict(os.environ, {"PROMO_LAUNCHED": "1"}):
            self.assertNotIn("출시 준비 중", promo.build_post(homes(), NOW))

    def test_stale_weather_is_rejected(self):
        h = homes()
        h["NORMAL"]["currentWeather"]["data"]["observedAt"] = "2026-12-30T18:00:00Z"
        with self.assertRaises(promo.PromoError) as e:
            promo.build_post(h, NOW)
        self.assertEqual(e.exception.code, 3)

    def test_missing_values_are_rejected(self):
        cases = [
            lambda h: h["NORMAL"]["currentWeather"].update(status="FAILED"),
            lambda h: h["NORMAL"]["dailyForecast"]["data"].update(days=[]),
            lambda h: h["NORMAL"]["sensitivityFeelings"]["data"]["groups"][0].update(temperatureTag=None),
            lambda h: h["COLD_SENSITIVE"]["outfit"]["data"]["outfit"].update(outer=[], top=[]),
        ]
        for breaks in cases:
            h = copy.deepcopy(homes())
            breaks(h)
            with self.assertRaises(promo.PromoError):
                promo.build_post(h, NOW)


class XWeightTest(unittest.TestCase):

    def test_korean_counts_double(self):
        self.assertEqual(promo.x_weight("ab 1°"), 5)
        self.assertEqual(promo.x_weight("날씨"), 4)
        self.assertEqual(promo.x_weight("→"), 2)


class RunTest(unittest.TestCase):

    def setUp(self):
        tmp = tempfile.mkdtemp()
        self.env = mock.patch.dict(os.environ, {
            "PROMO_STATE_FILE": os.path.join(tmp, "state.json"), "THREADS_ACCESS_TOKEN": "t",
            "X_CLIENT_ID": "c", "X_CLIENT_SECRET": "s", "X_REFRESH_TOKEN": "r", "THREADS_PUBLISH_WAIT": "0"})
        self.env.start()
        self.addCleanup(self.env.stop)
        fetch = mock.patch.object(promo, "fetch_homes", return_value=homes())
        fetch.start()
        self.addCleanup(fetch.stop)

    def test_dry_run_posts_nothing(self):
        with mock.patch.object(promo, "http") as http:
            self.assertEqual(promo.run([], NOW), 0)
        http.assert_not_called()

    def test_post_once_per_day_and_saves_rotated_x_token(self):
        responses = {
            "/v1.0/me/threads": {"id": "c1"}, "/v1.0/me/threads_publish": {"id": "p1"},
            "/2/oauth2/token": {"access_token": "a", "refresh_token": "r2"}, "/2/tweets": {"data": {"id": "x1"}},
        }

        def fake(method, url, **kw):
            return responses[promo.urllib.parse.urlsplit(url).path]

        with mock.patch.object(promo, "http", side_effect=fake) as http:
            self.assertEqual(promo.run(["--post"], NOW), 0)
            self.assertEqual(http.call_count, 4)
            self.assertEqual(promo.load_state()["x"]["refresh_token"], "r2")
            self.assertEqual(promo.run(["--post"], NOW), 0)
            self.assertEqual(http.call_count, 4)  # 같은 날 두 번째는 건너뜀

    def test_failed_platform_returns_error_and_is_retried(self):
        def fake(method, url, **kw):
            if "api.x.com" in url:
                raise promo.PromoError(4, "x down")
            return {"id": "1"}

        with mock.patch.object(promo, "http", side_effect=fake):
            self.assertEqual(promo.run(["--post"], NOW), 4)
        self.assertEqual(promo.load_state()["posted"], {"threads": "2026-12-31"})

    def test_unexpected_response_shape_exits_3(self):
        broken = homes()
        del broken["NORMAL"]["dailyForecast"]["data"]["days"][0]["issuedAt"]
        with mock.patch.object(promo, "fetch_homes", return_value=broken):
            with self.assertRaises(promo.PromoError) as e:
                promo.run(["--post"], NOW)
        self.assertEqual(e.exception.code, 3)

    def test_missing_config_stops_before_posting(self):
        with mock.patch.dict(os.environ, {"X_CLIENT_SECRET": ""}), mock.patch.object(promo, "http") as http:
            with self.assertRaises(promo.PromoError) as e:
                promo.run(["--post"], NOW)
        self.assertEqual(e.exception.code, 2)
        http.assert_not_called()


if __name__ == "__main__":
    unittest.main()
