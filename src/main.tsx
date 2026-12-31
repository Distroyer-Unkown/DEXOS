import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import Dock from "./Dock";
import FocusWidget from "./FocusWidget";
import Island from "./Island";
import NotionWidget from "./NotionWidget";
import "./styles.css";

const view = new URLSearchParams(window.location.search).get("view");

if (view) {
  document.body.classList.add("overlay-mode");
} else {
  document.body.classList.add("hub-mode");
}

function renderView() {
  switch (view) {
    case "island":
      return <Island />;
    case "dock":
      return <Dock />;
    case "focus":
      return <FocusWidget />;
    case "notion":
      return <NotionWidget />;
    default:
      return <App />;
  }
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>{renderView()}</React.StrictMode>
);
