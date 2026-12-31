import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import Island from "./Island";
import "./styles.css";

const params = new URLSearchParams(window.location.search);
const isIsland = params.get("view") === "island";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {isIsland ? <Island /> : <App />}
  </React.StrictMode>
);
