import { render } from "preact";
import { App } from "./app";
import "./style.css";

if (location.hash === "#onizleme") import("./sahne3d/onizleme").then((m) => m.onizleme(document.getElementById("app")!));
else render(<App />, document.getElementById("app")!);
