import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Metrics } from "./main";
import { display } from "./data";
it("displays measured zero and negative returns and distinguishes missing data", () => {
  const html = renderToStaticMarkup(
    <Metrics
      items={[
        ["Return", display(-32.25)],
        ["Steps", 0],
        ["Missing", display(undefined)],
      ]}
    />,
  );
  for (const value of ["-32.25", ">0<", "—"]) expect(html).toContain(value);
});
