import assert from "node:assert/strict";
import test from "node:test";
import { loadRenderer } from "./load-renderer.mjs";

test("clearing tile size preserves the saved output width", () => {
  const storage = new Map([["customWidth", "1920"]]);
  let tileSize = 256;
  let onChange;
  const jsx = (_, props) => {
    if (props.id === "custom-tile-size") onChange = props.onChange;
  };
  const { InputTileSize } = loadRenderer(
    "components/sidebar/settings-tab/input-tile-size.tsx",
    {
      "react/jsx-runtime": { jsx, jsxs: jsx },
      jotai: {
        useAtom: () => [tileSize, (value) => (tileSize = value)],
        useAtomValue: () => (text) => text,
      },
      localStorage: { removeItem: (key) => storage.delete(key) },
    },
  );

  InputTileSize();
  onChange({ currentTarget: { value: "" } });

  assert.equal(tileSize, null);
  assert.equal(storage.get("customWidth"), "1920");
});
