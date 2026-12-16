"""Add the X08C home page to a generated PhoneBox.Agent project before compilation."""

import json
import re
from pathlib import Path


def _defaults(source: str, page: dict) -> str:
    # v0.11.3's bundled defaults are JSON with comments. Only replace these
    # three plain JSON values, preserving comments and all other defaults.
    for key in ("pages", "display", "codexBar"):
        matches = list(re.finditer(rf'(?m)^  "{key}":\s*', source))
        if len(matches) != 1:
            raise ValueError(f"Expected one {key} in config.default.json")
        start = matches[0].end()
        value, end = json.JSONDecoder().raw_decode(source, start)
        if key == "pages":
            value = [page] + [p for p in value if p.get("id") != page["id"]]
            items = [json.dumps(p, ensure_ascii=False) for p in value]
            replacement = "[\n    " + ",\n    ".join(items) + "\n  ]"
        else:
            if key == "display":
                value["homePage"] = page["id"]
            else:
                value["providers"] = ["codex", "antigravity"]
                value["codexLiveQuota"] = False
            replacement = json.dumps(value, ensure_ascii=False)
        source = source[:start] + replacement + source[end:]
    return source


def apply(project: Path) -> None:
    """Patch only build inputs. AppPaths.EnsureConfig skips existing profiles."""
    page = json.loads(Path(__file__).with_name("page.json").read_text(encoding="utf-8"))
    if page["id"] != "monitor" or not page["enabled"]:
        raise ValueError("The X08C monitor page must be enabled")

    defaults_path = project / "config.default.json"
    defaults = _defaults(defaults_path.read_text(encoding="utf-8"), page)
    config_path = project / "Config.cs"
    config = config_path.read_text(encoding="utf-8")
    # NormalizePages would raise both one-row charts to two rows, covering
    # their neighbours. Keep the stock minimum everywhere else.
    anchor = "                var (minW, minH) = Catalog.MinSize(w.Type);"
    patch = anchor + """
                // X08C has two compact charts above the memory and network widgets.
                if (p.Id == "monitor" && w.Type == "chart" && (w.Id is "cpu" or "gpu"))
                    minH = 1;"""
    if config.count(anchor) != 1:
        raise ValueError("Cannot identify ConfigStore.NormalizePages chart size check")
    if patch not in config:
        config = config.replace(anchor, patch)

    defaults_path.write_bytes(defaults.encode("utf-8"))
    config_path.write_bytes(config.encode("utf-8"))
