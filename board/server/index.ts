import { openStore } from "../../shared/server/store.ts";
import { App } from "./app.ts";
import { Board } from "./board.ts";
import { loadConfig } from "./config.ts";

const config = loadConfig(), store = await openStore(config.data, "board"), board = new Board(config, store);
await board.start();
const app = new App(board), server = app.server();
server.listen(config.port, config.host, () => console.log(`Board: ${config.origin}`));
void board.refresh(true).catch((error) => console.error(error));
app.run(() => board.refresh(), () => { server.close(); server.closeAllConnections(); store.close?.(); });
