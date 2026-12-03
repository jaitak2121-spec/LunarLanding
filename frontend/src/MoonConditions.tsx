export type InitialConditions = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  roll: number;
  pitch: number;
  yaw: number;
};
export type FixedControls = {
  throttle: number;
  roll: number;
  pitch: number;
  yaw: number;
};
export type MoonScenario = {
  id: string;
  outcome: string;
  config: {
    seed: number;
    model: string | null;
    site?: string | null;
    approach?: string;
    initial: InitialConditions | null;
    controls: FixedControls;
  };
};

const startingFields = [
  { key: "x", label: "X offset (m)", min: -2.9, max: 2.9, step: 0.05 },
  { key: "y", label: "Y offset (m)", min: -2.9, max: 2.9, step: 0.05 },
  { key: "z", label: "Starting altitude (m)", min: 0.45, max: 3.8, step: 0.05 },
  { key: "vx", label: "X velocity (m/s)", min: -2, max: 2, step: 0.05 },
  { key: "vy", label: "Y velocity (m/s)", min: -2, max: 2, step: 0.05 },
  { key: "vz", label: "Vertical velocity (m/s)", min: -2, max: 2, step: 0.05 },
  { key: "roll", label: "Starting roll (°)", min: -25, max: 25, step: 1 },
  { key: "pitch", label: "Starting pitch (°)", min: -25, max: 25, step: 1 },
  { key: "yaw", label: "Starting yaw (°)", min: -180, max: 180, step: 1 },
] as const;
const controlFields = ["roll", "pitch", "yaw"] as const;

export function MoonConditions({
  initial,
  defaults,
  changeInitial,
  fixed,
  changeFixed,
}: {
  initial: InitialConditions | null;
  defaults: InitialConditions;
  changeInitial: (value: InitialConditions | null) => void;
  fixed: FixedControls | null;
  changeFixed: (value: FixedControls) => void;
}) {
  return (
    <details className="moon-conditions">
      <summary>Flight parameters</summary>
      <label className="moon-check">
        <input
          type="checkbox"
          checked={initial !== null}
          onChange={(event) =>
            changeInitial(event.target.checked ? { ...defaults } : null)
          }
        />{" "}
        Set starting pose and velocity
      </label>
      {initial && (
        <div className="moon-form">
          {startingFields.map(({ key, label, min, max, step }) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min={min}
                max={max}
                step={step}
                value={initial[key]}
                onChange={(event) =>
                  changeInitial({
                    ...initial,
                    [key]: Number(event.target.value),
                  })
                }
              />
            </label>
          ))}
        </div>
      )}
      {fixed && (
        <>
          <p>
            Fixed controls hold the same thrust and rotation commands for the
            whole flight. A 50% throttle balances lunar gravity with an upright
            lander.
          </p>
          <div className="moon-form">
            <label>
              Fixed throttle (%)
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={fixed.throttle * 100}
                onChange={(event) =>
                  changeFixed({
                    ...fixed,
                    throttle: Number(event.target.value) / 100,
                  })
                }
              />
            </label>
            {controlFields.map((axis) => (
              <label key={axis}>
                Fixed {axis} command
                <input
                  type="number"
                  min="-1"
                  max="1"
                  step=".05"
                  value={fixed[axis]}
                  onChange={(event) =>
                    changeFixed({
                      ...fixed,
                      [axis]: Number(event.target.value),
                    })
                  }
                />
              </label>
            ))}
          </div>
        </>
      )}
    </details>
  );
}
