import { FixedPage } from "../page/FixedPage.ts";
import { PlayersWindow } from "./PlayersWindow.ts";

FixedPage.hold();
new PlayersWindow().start();
