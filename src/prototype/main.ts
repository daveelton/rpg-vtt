import { RoomsPrototype } from "./RoomsPrototype.ts";

const status = document.querySelector<HTMLOutputElement>("#status")!;
new RoomsPrototype(document.querySelector<HTMLFormElement>("#controls")!, status)
  .start()
  .catch((error) => { status.value = `Something went wrong: ${error.message}`; });
