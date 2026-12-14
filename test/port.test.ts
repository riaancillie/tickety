import { describe, expect, it } from "vitest";
import { PORT_COUNT, PORT_MIN, candidatePorts, portForProject, projectKey } from "../src/shared/port";

describe("portForProject", () => {
  it("is stable across separator, case and trailing-slash spelling", () => {
    const a = portForProject("C:\\Wrk\\Indigo1\\Tickety");
    const b = portForProject("c:/wrk/indigo1/tickety/");
    expect(a).toBe(b);
  });

  it("always lands inside the reserved range", () => {
    for (const path of ["a", "b", "C:\\x", "/home/user/code/deep/project", "C:/wrk/Indigo1/Tickety"]) {
      const port = portForProject(path);
      expect(port).toBeGreaterThanOrEqual(PORT_MIN);
      expect(port).toBeLessThan(PORT_MIN + PORT_COUNT);
    }
  });

  it("derives a stable project key", () => {
    expect(projectKey("C:\\Wrk\\Ticket")).toBe(projectKey("c:/wrk/ticket/"));
    expect(projectKey("C:\\a")).not.toBe(projectKey("C:\\b"));
  });
});

describe("candidatePorts", () => {
  it("starts at the hashed port", () => {
    expect(candidatePorts(PORT_MIN + 4, 3)).toEqual([PORT_MIN + 4, PORT_MIN + 5, PORT_MIN + 6]);
  });

  it("wraps inside the range", () => {
    expect(candidatePorts(PORT_MIN + PORT_COUNT - 1, 3)).toEqual([PORT_MIN + PORT_COUNT - 1, PORT_MIN, PORT_MIN + 1]);
  });

  it("normalises an out-of-range base", () => {
    expect(candidatePorts(1234, 1)).toEqual([PORT_MIN]);
  });
});
