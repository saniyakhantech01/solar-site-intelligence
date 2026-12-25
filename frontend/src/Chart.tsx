import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
} from "recharts";
export default function Chart({
  rows,
  label,
  line = false,
}: {
  rows: { period: string; value: number | null }[];
  label: string;
  line?: boolean;
}) {
  const Plot = line ? LineChart : BarChart;
  return (
    <div className="chart" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <Plot data={rows} margin={{ right: 20, top: 15 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="period"
            tickLine={false}
            axisLine={false}
            tickMargin={10}
          />
          <YAxis width={58} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{ background: "var(--card)", borderRadius: 10 }}
            cursor={{ fill: "#22a87616" }}
          />
          {line ? (
            <Line
              name={label}
              dataKey="value"
              stroke="#22a876"
              dot={false}
              isAnimationActive={false}
            />
          ) : (
            <Bar
              name={label}
              dataKey="value"
              fill="var(--bar)"
              radius={[5, 5, 0, 0]}
              maxBarSize={52}
              isAnimationActive={false}
            />
          )}
        </Plot>
      </ResponsiveContainer>
    </div>
  );
}
