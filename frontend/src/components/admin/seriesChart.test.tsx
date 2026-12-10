import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SeriesChart } from "@/components/admin/AnalyticsCharts";

const points = [
  { date: "2026-11-01", value: 1000 },
  { date: "2026-11-02", value: 3000 },
];
const previous = [
  { date: "2026-10-01", value: 2000 },
  { date: "2026-10-02", value: 500 },
];

describe("SeriesChart previous period", () => {
  it("draws the aligned previous line, a legend, and a table column", () => {
    const { container } = render(<SeriesChart label="Revenue per day" kind="line" unit="money" monthly={false} valueHeading="Revenue" points={points} previous={previous} />);
    expect(screen.getByText("Previous period")).toBeInTheDocument();
    expect(container.querySelectorAll("path[stroke-dasharray]")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "View as table" }));
    expect(screen.getByRole("columnheader", { name: "Previous period" })).toBeInTheDocument();
  });

  it("degrades to no previous line when the series is absent or misaligned", () => {
    const { container, rerender } = render(<SeriesChart label="Revenue per day" kind="line" unit="money" monthly={false} valueHeading="Revenue" points={points} />);
    expect(container.querySelectorAll("path[stroke-dasharray]")).toHaveLength(0);
    expect(screen.queryByText("Previous period")).not.toBeInTheDocument();
    rerender(<SeriesChart label="Revenue per day" kind="line" unit="money" monthly={false} valueHeading="Revenue" points={points} previous={previous.slice(0, 1)} />);
    expect(container.querySelectorAll("path[stroke-dasharray]")).toHaveLength(0);
  });
});
