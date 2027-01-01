import { FixedPage } from "../page/FixedPage.ts";
import { GmWindow } from "./GmWindow.ts";

FixedPage.hold();
void new GmWindow().start();
