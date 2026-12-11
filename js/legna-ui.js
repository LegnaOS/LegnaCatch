/*
 * LegnaCatch UI layer: tabbed options navigation/search polish and a
 * lightweight live status line for the popup. Purely additive — it never
 * replaces the original capture, download or persistence logic.
 */
(function () {
    "use strict";

    if (document.body.classList.contains("lc-options")) {
        initOptions();
    } else if (document.body.classList.contains("popupBody")) {
        initPopup();
    }

    function initOptions() {
        const tabs = Array.from(document.querySelectorAll(".lc-tab[data-tab]"));
        if (!tabs.length) { return; }
        const sections = Array.from(document.querySelectorAll("section[data-tab]"));
        const sectionsFor = new Map();
        for (const section of sections) {
            const key = section.getAttribute("data-tab");
            if (!sectionsFor.has(key)) { sectionsFor.set(key, []); }
            sectionsFor.get(key).push(section);
        }

        let activeTab = tabs.find(tab => tab.classList.contains("lc-tab-active")) || tabs[0];
        let query = "";

        function render() {
            const searching = !!query;
            for (const section of sections) {
                const inActive = section.getAttribute("data-tab") === activeTab.getAttribute("data-tab");
                section.classList.toggle("lc-tab-hidden", !searching && !inActive);
            }
            for (const tab of tabs) {
                const on = !searching && tab === activeTab;
                tab.classList.toggle("lc-tab-active", on);
                tab.setAttribute("aria-selected", on ? "true" : "false");
                const list = sectionsFor.get(tab.getAttribute("data-tab")) || [];
                const count = searching ? list.filter(section => !section.classList.contains("lc-filtered-out")).length : 0;
                let badge = tab.querySelector(".lc-tab-badge");
                if (count) {
                    if (!badge) {
                        badge = document.createElement("span");
                        badge.className = "lc-tab-badge";
                        tab.appendChild(badge);
                    }
                    badge.textContent = String(count);
                } else if (badge) {
                    badge.remove();
                }
            }
        }

        for (const tab of tabs) {
            tab.addEventListener("click", function () {
                if (activeTab === tab) { return; }
                activeTab = tab;
                render();
                window.scrollTo({ top: 0, behavior: "smooth" });
            });
        }

        const input = document.getElementById("lcSearch");
        const hint = document.createElement("div");
        hint.className = "lc-search-hint";
        document.body.appendChild(hint);

        function apply(raw) {
            query = String(raw || "").trim().toLowerCase();
            for (const section of sections) {
                const text = section.innerText.toLowerCase();
                section.classList.toggle("lc-filtered-out", !!query && !text.includes(query));
            }
            if (query) { window.scrollTo({ top: 0, behavior: "smooth" }); }
            render();
            hint.classList.toggle("show", !!query);
            if (query) {
                const shown = sections.filter(section => !section.classList.contains("lc-filtered-out")).length;
                hint.textContent = shown ? "匹配 " + shown + " 项设置 · Esc 清除" : "没有匹配的设置 · Esc 清除";
            }
        }

        const topBtn = document.createElement("button");
        topBtn.type = "button";
        topBtn.className = "lc-top-btn";
        topBtn.title = "回到顶部";
        topBtn.setAttribute("aria-label", "回到顶部");
        topBtn.textContent = "↑";
        topBtn.addEventListener("click", function () {
            window.scrollTo({ top: 0, behavior: "smooth" });
        });
        document.body.appendChild(topBtn);
        window.addEventListener("scroll", function () {
            topBtn.classList.toggle("show", window.scrollY > 600);
        }, { passive: true });

        if (input) {
            input.addEventListener("input", function () { apply(input.value); });
            input.addEventListener("keydown", function (event) {
                if (event.key === "Escape") {
                    input.value = "";
                    apply("");
                    input.blur();
                }
            });
        }
        document.addEventListener("keydown", function (event) {
            const tag = (document.activeElement && document.activeElement.tagName) || "";
            if (event.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(tag) && input) {
                event.preventDefault();
                input.focus();
            }
        });

        render();
    }

    function initPopup() {
        const down = document.getElementById("down");
        const moreToggle = document.getElementById("lcMoreToggle");
        if (down && moreToggle) {
            moreToggle.addEventListener("click", function (event) {
                event.preventDefault();
                event.stopPropagation();
                down.classList.toggle("lc-more-open");
                moreToggle.textContent = down.classList.contains("lc-more-open") ? "×" : "···";
            });
        }

        const status = document.getElementById("lcStatus");
        const currentCount = document.querySelector("#currentTab #quantity");
        if (!status) { return; }

        function refresh() {
            const enabled = typeof G === "undefined" || G.enable !== false;
            const count = Number((currentCount && currentCount.textContent || "").replace(/\D+/g, "")) || 0;
            status.classList.toggle("is-off", !enabled);
            if (!enabled) {
                status.textContent = "已暂停";
            } else {
                status.textContent = count > 0 ? "正在捕获 · " + count + " 项" : "正在捕获，等待资源";
            }
        }

        refresh();
        setInterval(refresh, 1200);
        if (currentCount && window.MutationObserver) {
            new MutationObserver(refresh).observe(currentCount, {
                childList: true,
                characterData: true,
                subtree: true,
            });
        }
    }
})();
