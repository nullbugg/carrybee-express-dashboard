"use client";
/**
 * Dark / Light theme. The choice is stored in localStorage ("cb-theme") and set on <html data-theme>
 * by an inline script before the first paint (no flash). ?theme=light|dark in the URL also sets it,
 * as in the Streamlit app. Every colour is a CSS variable; charts read their tokens from useChartTokens.
 */
import { useSyncExternalStore } from "react";
import { TOKENS, type ChartTokens, type Theme } from "@/lib/theme";

export const THEME_SCRIPT = `(function(){try{var d=document.documentElement,q=new URLSearchParams(location.search).get("theme"),t=q==="light"||q==="dark"?q:localStorage.getItem("cb-theme");if(t!=="light"&&t!=="dark")t="dark";d.setAttribute("data-theme",t);d.setAttribute("data-js","");if(localStorage.getItem("cb-sidebar")==="collapsed")d.setAttribute("data-sidebar","collapsed");if(q)localStorage.setItem("cb-theme",t)}catch(e){document.documentElement.setAttribute("data-theme","dark")}})()`;

function read(): Theme {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read, () => "dark");
}

export function useChartTokens(): ChartTokens {
  return TOKENS[useTheme()];
}

export function setTheme(t: Theme) {
  document.documentElement.setAttribute("data-theme", t);
  try {
    localStorage.setItem("cb-theme", t);
    const url = new URL(window.location.href);
    if (url.searchParams.has("theme")) {          // keep a shared ?theme= link in step
      url.searchParams.set("theme", t);
      window.history.replaceState(window.history.state, "", url);
    }
  } catch { /* storage blocked: the page still switches */ }
}
