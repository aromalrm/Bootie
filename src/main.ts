import { startBall } from "./ball-app";
import { createBridge } from "./bridge";

// Desktop overlay (and the full-window browser preview from `npm run dev`).
void createBridge().then((bridge) => startBall(document.getElementById("stage") as HTMLCanvasElement, bridge));
