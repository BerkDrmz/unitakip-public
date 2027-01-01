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
    school.request.get.return_value = MagicMock(status=200, headers={"content-type": "application/json"}, text=lambda: "0")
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
    school.request.get.assert_called_once_with(helper.SESSION_URL, max_redirects=0, timeout=10000)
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


def test_automatic_setup_creates_private_environment_then_reuses_it(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    args = ["file.py", "--setup", "https://panel.example.org"]
    monkeypatch.setattr(helper.sys, "argv", args)
    run = MagicMock(return_value=MagicMock(returncode=0))
    monkeypatch.setattr(helper.subprocess, "run", run)
    monkeypatch.setattr(helper, "consent", lambda _: pytest.fail("unexpected install prompt"))
    with pytest.raises(SystemExit) as result:
        helper.prepare(automatic=True)
    assert result.value.code == 0
    calls = [call.args[0] for call in run.call_args_list]
    assert "venv" in calls[0] and "pip" in calls[1] and "playwright==1.64.1" in calls[1]
    assert calls[2][-2:] == args[1:]
    python = Path(calls[2][0])
    assert python.is_relative_to(tmp_path)
    python.parent.mkdir(parents=True)
    python.touch()
    run.reset_mock()
    with pytest.raises(SystemExit):
        helper.prepare(automatic=True)
    assert run.call_count == 2
    assert run.call_args_list[0].args[0][-1] == "import playwright.sync_api"
    assert run.call_args.args[0] == calls[2]


def test_automatic_setup_rejects_insecure_destination(monkeypatch):
    monkeypatch.setattr(helper, "PANEL", "__UNITAKIP_PANEL__")
    monkeypatch.setattr(helper.sys, "argv", ["file.py", "--setup", "http://panel.example.org"])
    monkeypatch.setattr(helper, "prepare", lambda _: pytest.fail("unexpected setup"))
    with pytest.raises(SystemExit, match="panelindeki"):
        helper.main()
