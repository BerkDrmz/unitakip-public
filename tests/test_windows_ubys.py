"""Windows yardımcısı için çevrimdışı aktarım ve onay kontrolleri."""
import importlib.util
from pathlib import Path
from unittest.mock import MagicMock

import pytest

path = Path(__file__).resolve().parents[1] / "cloud/cloudflare/ui/src/windows/unitakip-ubys.py"
spec = importlib.util.spec_from_file_location("windows_ubys", path)
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)


@pytest.mark.parametrize("approve", [False, True])
def test_windows_ubys_requires_consent_and_isolates_panel(monkeypatch, approve):
    origin = "https://panel.example.org"
    monkeypatch.setattr(helper, "PANEL", origin)
    answers = iter(["", "e" if approve else "h"])
    monkeypatch.setattr("builtins.input", lambda _: next(answers))
    browser, panel, school = MagicMock(), MagicMock(), MagicMock()
    browser.new_context.side_effect = [panel, school]
    school.pages = [MagicMock(url=helper.SCHOOL + "/student")]
    entry = {"name": "sid", "value": "test", "path": "/", "expires": -1}
    school.cookies.return_value = [dict(entry, domain=helper.HOST), dict(entry, domain="other.test", value="exclude")]
    panel.request.post.return_value.json.return_value = {"ok": True, "step": "done"}
    if approve:
        helper.connect(browser)
    else:
        with pytest.raises(SystemExit, match="iptal"):
            helper.connect(browser)
        school.cookies.assert_not_called()
    calls = panel.request.post.call_args_list
    assert len(calls) == (2 if approve else 1)
    assert calls[-1].args == (origin + "/auth/logout",)
    assert all(call.kwargs["max_redirects"] == 0 for call in calls)
    if approve:
        assert calls[0].args == (origin + "/api/sites/login",)
        assert calls[0].kwargs["data"] == {"id": "ubys", "ubysBrowser": [entry]}
        assert calls[0].kwargs["headers"] == {"Origin": origin}


def test_windows_helper_without_panel_stops_before_setup():
    with pytest.raises(SystemExit, match="panelindeki"):
        helper.main()
