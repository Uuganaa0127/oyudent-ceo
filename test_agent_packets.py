"""Pure packet and privacy checks. Inference is mocked and no device is contacted."""
import json
import unittest
from unittest.mock import patch

import agent_packets as packets


NOW = 1798617600
JOB = "12345678-1234-4abc-9234-123456789abc"


def request(agent="projects", label="Active projects", value=5, lang="en"):
    report = dict(agent=agent, lang=lang, date="2026-12-30", facts=[dict(label=label, value=value)])
    return packets.make_request(report, JOB, "mac", "home", NOW)


class PacketTests(unittest.TestCase):
    def test_filters_private_and_financial_fields(self):
        for lang, label, bank in (("en", "Pending budgets", "Bank expenses"),
                                  ("mn", "Хүлээгдэж буй төсөв", "Банкны зарлага")):
            report = dict(agent="finance", lang=lang, date="2026-12-30",
                          title="private", source={"id": "private"}, steps=["private"],
                          prompt="private", caption="private", model="private",
                          facts=[dict(label=label, value=3, unknown="private"),
                                 dict(label=bank + " · 2026-12", value="₮3,000,000"),
                                 dict(label=bank, value=3000000),
                                 dict(label="private", value=1)])
            packet = packets.make_request(report, JOB, "home", "work", NOW)
            self.assertEqual(json.loads(json.dumps(packet)),
                             dict(id=JOB, source="home", target="work", agent="finance",
                                  created=NOW, lang=lang, date="2026-12-30",
                                  facts=[dict(label=label, value=3)]))
            self.assertIn("unknown", report["facts"][0])

    def test_builtin_counts_and_ratios(self):
        with patch("agents.generate") as generate:
            for key, label in (("hr", "Active employees"), ("finance", "Over budget"),
                               ("social", "In review"), ("ceo", "Open this month"),
                               ("events", "Active events"), ("projects", "Active projects"),
                               ("courses", "Active courses")):
                job = request(key, label, 0)
                reply = packets.make_response(job, "", NOW+1)
                self.assertTrue(reply["ok"])
                self.assertEqual((reply["source"], reply["target"], reply["agent"], reply["model"]),
                                 ("home", "mac", key, ""))
                self.assertIn(label + " · 0", reply["text"])
            job = request("courses", "Гүйцэтгэсэн алхам", "2 / 11", "mn")
            self.assertIn("Гүйцэтгэсэн алхам · 2 / 11", packets.make_response(job, "", NOW)["text"])
            generate.assert_not_called()

    def test_request_shape_route_dates_and_expiry(self):
        job = request()
        self.assertEqual(packets.validate_request(job, "mac", "home", NOW+86399), job)
        for clock in (NOW-1, NOW+86400, NOW+0.1, True):
            with self.assertRaises(ValueError):
                packets.validate_request(job, "mac", "home", clock)
        for patch_values in (dict(source="work"), dict(target="mac"), dict(agent="hr"),
                             dict(lang="mn"), dict(agent=[]), dict(date="2026-02-29"),
                             dict(date="20260102"), dict(created=True), dict(created=float(NOW)),
                             dict(id=JOB.upper()), dict(id=JOB.replace("4abc", "1abc")),
                             dict(id=JOB.replace("9234", "0234")), dict(prompt="untrusted"),
                             dict(model="untrusted"), dict(facts=[]), dict(facts=job["facts"] * 2)):
            with self.subTest(patch_values=patch_values), self.assertRaises(ValueError):
                packets.validate_request({**job, **patch_values}, "mac", "home", NOW)
        with self.assertRaises(ValueError):
            packets.validate_request(job, "home", "mac", NOW)
        for who in ("mac", "unknown"):
            with self.assertRaises(ValueError):
                packets.validate_request(dict(job, target=who), "mac", who, NOW)

    def test_untrusted_counts_and_extra_fields(self):
        for bad in (True, 3.0, -1, 10**10, "1 / 2", "3", "₮3", None, {}):
            with self.subTest(value=bad), self.assertRaises(ValueError):
                request(value=bad)
        for bad in ("10 / 9", "2 / 0", "02 / 3", "1 / 2\n", "1/3", "ask something", 3):
            with self.subTest(value=bad), self.assertRaises(ValueError):
                request("courses", "Steps complete", bad)
        for fact in (dict(label="Private label", value=1), dict(label="Active projects", value=1, more="data"),
                     dict(label=[], value=1), None):
            with self.assertRaises(ValueError):
                packets.validate_request(dict(request(), facts=[fact]), "mac", "home", NOW)

    def test_model_selection_and_social_summary(self):
        job = request("social", "In review", 2)
        with patch("agents.generate", return_value={"report": {"answer": "A"*7000}}) as generate:
            with self.assertRaises(ValueError):
                packets.make_response(dict(job, model="sent"), "", NOW)
            generate.assert_not_called()
            reply = packets.make_response(job, "local", NOW+1)
            report = generate.call_args.args[0]["report"]
            self.assertEqual(report, dict(title="Content review", agent="ceo", lang="en", date=job["date"],
                                          facts=job["facts"], prompt="", model="local"))
            self.assertEqual(reply, dict(id=JOB, source="home", target="mac", agent="social",
                                         model="local", text="A"*6000, ok=True, created=NOW+1))

    def test_failure_is_safe_and_response_uses_processor_route(self):
        with patch("agents.generate", side_effect=ValueError("private prompt and local path")):
            reply = packets.make_response(request(), "local", NOW)
        self.assertFalse(reply["ok"])
        self.assertNotIn("private", reply["text"])
        self.assertEqual(packets.validate_response(reply, "home", "mac", NOW+2), reply)
        for bad in (dict(ok=0), dict(model=[]), dict(text=""), dict(text="a"*6001),
                    dict(text="bad\0"), dict(link="untrusted"), dict(agent="unknown")):
            with self.assertRaises(ValueError):
                packets.validate_response(dict(reply, **bad), "home", "mac", NOW)
        with self.assertRaises(ValueError):
            packets.validate_response(reply, "mac", "home", NOW)
        with self.assertRaises(ValueError):
            packets.validate_response(reply, "home", "mac", NOW+86400)


if __name__ == "__main__":
    unittest.main()
