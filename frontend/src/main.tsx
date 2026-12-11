import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

try {
  if (localStorage.getItem("teks-besar") === "1") document.documentElement.classList.add("teks-besar");
} catch {
  /* penyimpanan lokal tidak tersedia */
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
