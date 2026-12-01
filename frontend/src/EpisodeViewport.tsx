import { lazy, Suspense, useCallback, useState } from "react";
import { Orbit } from "lucide-react";
import type { Frame } from "./data";

const LanderScene = lazy(() => import("./LanderScene"));
export default function EpisodeViewport({
  frame,
  first,
}: {
  frame?: Frame;
  first?: Frame;
}) {
  const [mode, select] = useState("3d");
  const [failed, fail] = useState(false);
  const onFailure = useCallback(() => fail(true), []);
  const hasGeometry = Boolean(
    first?.scene && first.geometry && frame?.geometry,
  );
  const use3d = hasGeometry && !failed && mode === "3d";
  const native = frame && (
    <img
      src={"data:image/webp;base64," + frame.image}
      alt={"Gymnasium lander at step " + frame.step}
    />
  );
  return (
    <>
      <div className="viewport">
        {frame ? (
          use3d ? (
            <Suspense fallback={native}>
              <LanderScene
                layout={first!.scene!}
                initial={first!.geometry!}
                frame={frame}
                onFailure={onFailure}
              />
            </Suspense>
          ) : (
            native
          )
        ) : (
          <div>
            <Orbit aria-hidden="true" size={58} strokeWidth={1} />
            <h3>Ready for an episode</h3>
            <p>Launch a policy to view its trajectory.</p>
          </div>
        )}
      </div>
      {frame && (
        <div className="view-options">
          <label>
            View mode
            <select
              value={use3d ? "3d" : "2d"}
              onChange={(e) => select(e.target.value)}
            >
              <option value="3d" disabled={!hasGeometry || failed}>
                3D terrain
              </option>
              <option value="2d">Native 2D</option>
            </select>
          </label>
          <small>
            {failed
              ? "WebGL unavailable. Showing Gymnasium’s recorded image."
              : use3d
                ? "Drag to orbit · scroll to zoom. Depth and lighting illustrate the 2D benchmark."
                : !hasGeometry
                  ? "This recording contains native 2D images."
                  : "Gymnasium’s native renderer."}
          </small>
        </div>
      )}
    </>
  );
}
