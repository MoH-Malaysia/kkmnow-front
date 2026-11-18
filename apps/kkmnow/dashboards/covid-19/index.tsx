import { routes } from "@lib/routes";
import {
  AgencyBadge,
  Container,
  Hero,
  Section,
  Slider,
  StateDropdown,
} from "datagovmy-ui/components";
import { CountryAndStates } from "datagovmy-ui/constants";
import { SliderProvider } from "datagovmy-ui/contexts/slider";
import { numFormat, toDate } from "datagovmy-ui/helpers";
import { useData, useTranslation } from "datagovmy-ui/hooks";
import dynamic from "next/dynamic";
import Link from "next/link";
import { FunctionComponent, ReactNode } from "react";

/**
 * COVID-19 Dashboard: cases and vaccinations, the two streams still collected.
 * Everything else the old COVID-19 and vaccination dashboards showed is archived (see ARCHIVED).
 */

const Timeseries = dynamic(() => import("datagovmy-ui/charts/timeseries"), { ssr: false });

const CASES_COLOR = "#DC2626";
const VAX_COLOR = "#2563EB";
const COVERAGE = ["partial", "full", "booster", "booster2"] as const;
/** Indicators that are no longer collected, with the last day of data. */
const ARCHIVED = [
  { key: "deaths", until: "2025-05-31" },
  { key: "tests", until: "2025-05-31" },
  { key: "hospital", until: "2025-05-31" },
  { key: "clusters", until: "2025-04-30" },
  { key: "vax_type", until: "2025-01-31" },
  { key: "vax_brand", until: "2025-02-22" },
  { key: "pkrc", until: "2022-12-01" },
] as const;
const ARCHIVE_URL = "https://github.com/MoH-Malaysia/covid19-public";

type DayValue = { date: string; value: number | null };
/** perc is null for a state: doses are counted where they were given, not where people live */
type Dose = { total: number; perc: number | null };

export interface COVID19Props {
  last_updated: string;
  params: { state: string };
  /** source files the build is still waiting for; the page then shows the public series only */
  pending: string[];
  cases: {
    data_as_of: string;
    official_until: string;
    pending: boolean;
    timeseries: { x: number[]; cases: (number | null)[]; line: (number | null)[] };
    gaps: { from: string; to: string }[];
    stats: { latest: DayValue; d7: number; d28: number; days_28: number; total: number };
    areas:
      | {
          level: "state";
          rows: { name: string; code: string; d7: number; d28: number; rate28: number }[];
        }
      | {
          level: "district";
          week: { from: string; to: string };
          since: string;
          rows: { name: string; w1: number; w4: number; total: number }[];
        };
  };
  vax: {
    data_as_of: string;
    switch_date: string;
    pending: boolean;
    timeseries: { x: number[]; daily: number[]; line: (number | null)[]; cumul: number[] };
    stats: { total: number; since_switch: number; d28: number; latest: DayValue };
    coverage: { as_of: string; population: number } & Record<(typeof COVERAGE)[number], Dose>;
    areas:
      | {
          level: "state";
          rows: { name: string; code: string; cumul: number; d28: number; since_switch: number }[];
        }
      | {
          level: "district";
          rows: { name: string; cumul: number; d28: number; since_switch: number }[];
        };
  };
}

const Stat: FunctionComponent<{
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  color?: string;
}> = ({ label, value, sub, color }) => (
  <div className="border-outline dark:border-washed-dark rounded-xl border p-4">
    <p className="text-dim text-sm">{label}</p>
    <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color }}>
      {value}
    </p>
    {sub && <p className="text-dim mt-0.5 text-xs">{sub}</p>}
  </div>
);

const Segmented: FunctionComponent<{
  options: { label: string; value: string }[];
  value: string;
  onChange: (v: string) => void;
}> = ({ options, value, onChange }) => (
  <div className="border-outline dark:border-washed-dark inline-flex rounded-full border p-0.5 text-sm">
    {options.map(o => (
      <button
        key={o.value}
        onClick={() => onChange(o.value)}
        className={`rounded-full px-3 py-1 transition ${
          o.value === value
            ? "bg-black text-white dark:bg-white dark:text-black"
            : "text-dim hover:text-black dark:hover:text-white"
        }`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

/** Ranked rows with a bar for the first number column. */
const Ranked: FunctionComponent<{
  head: string[];
  rows: { name: ReactNode; key: string; values: (number | string)[] }[];
  color: string;
}> = ({ head, rows, color }) => {
  const max = Math.max(...rows.map(r => Number(r.values[0]) || 0), 1);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-sm">
        <thead>
          <tr className="text-dim border-outline dark:border-washed-dark border-b text-left text-xs">
            {head.map((h, i) => (
              <th
                key={h}
                className={`py-2 font-medium ${i > 0 ? "pl-4 text-right" : ""} ${i === 1 ? "w-2/5" : ""}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.key} className="border-outline/60 dark:border-washed-dark/60 border-b">
              <td className="py-2 font-medium">{r.name}</td>
              {r.values.map((v, i) => (
                <td key={i} className="py-2 pl-4 text-right tabular-nums">
                  {i === 0 ? (
                    <div className="flex items-center justify-end gap-3">
                      <div className="bg-washed dark:bg-washed-dark hidden h-2 flex-1 overflow-hidden rounded-full sm:block">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${(100 * (Number(v) || 0)) / max}%`,
                            backgroundColor: color,
                          }}
                        />
                      </div>
                      <span className="w-20">
                        {typeof v === "number" ? numFormat(v, "standard") : v}
                      </span>
                    </div>
                  ) : typeof v === "number" ? (
                    numFormat(v, "standard")
                  ) : (
                    v
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const COVID19Dashboard: FunctionComponent<COVID19Props> = ({
  last_updated,
  params,
  pending,
  cases,
  vax,
}) => {
  const { t, i18n } = useTranslation(["dashboard-covid", "common"]);
  const state = CountryAndStates[params.state];
  const day = (d: string) => toDate(d, "d MMM yyyy", i18n.language);
  const n = (v: number | null | undefined) =>
    v === null || v === undefined ? "–" : numFormat(v, "standard");
  const last = (xs: number[]) => xs.length - 1;
  const since = (xs: number[], days: number) => Math.max(0, xs.length - 1 - days);

  const { data, setData } = useData({
    cases_minmax: [since(cases.timeseries.x, 730), last(cases.timeseries.x)],
    vax_minmax: [0, last(vax.timeseries.x)],
    vax_view: "daily",
  });
  const [c0, c1] = data.cases_minmax;
  const [v0, v1] = data.vax_minmax;
  const cumulative = data.vax_view === "cumul";
  const national = params.state === "mys";
  const coverageMax = Math.max(...COVERAGE.map(k => vax.coverage[k].total), 1);
  const stateLink = (code: string, name: string) => (
    <Link href={`${routes.COVID_19}/${code}`} className="hover:underline">
      {name}
    </Link>
  );

  return (
    <>
      <Hero
        background="red"
        category={[t("common:categories.healthcare"), "text-danger"]}
        header={[t("header")]}
        description={[t("description")]}
        action={<StateDropdown url={routes.COVID_19} currentState={params.state} />}
        last_updated={last_updated}
        agencyBadge={<AgencyBadge agency="moh" />}
      />

      <Container className="min-h-screen">
        {pending.length > 0 && (
          <div className="mt-8 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
            {t("pending")}
          </div>
        )}

        {/* Cases */}
        <Section
          title={t("cases_header", { state })}
          description={t("cases_desc")}
          date={`${cases.data_as_of} 23:59`}
        >
          <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Stat
              label={t("cases_latest")}
              value={n(cases.stats.latest.value)}
              sub={day(cases.stats.latest.date)}
              color={CASES_COLOR}
            />
            <Stat
              label={t("cases_d7")}
              value={n(cases.stats.d7)}
              sub={t("ending", { date: day(cases.data_as_of) })}
            />
            <Stat
              label={t("cases_d28")}
              value={n(cases.stats.d28)}
              sub={
                cases.stats.days_28 < 28
                  ? t("days_reported", { count: cases.stats.days_28 })
                  : undefined
              }
            />
          </div>

          <SliderProvider>
            {play => (
              <>
                <Timeseries
                  id="covid-cases"
                  className="h-[350px]"
                  title={t("cases_chart")}
                  enableAnimation={!play}
                  data={{
                    labels: cases.timeseries.x.slice(c0, c1 + 1),
                    datasets: [
                      {
                        type: "line",
                        label: t("avg_7d"),
                        data: cases.timeseries.line.slice(c0, c1 + 1),
                        borderColor: CASES_COLOR,
                        borderWidth: 1.5,
                      },
                      {
                        type: "bar",
                        label: t("cases_daily"),
                        data: cases.timeseries.cases.slice(c0, c1 + 1),
                        backgroundColor: `${CASES_COLOR}40`,
                      },
                    ],
                  }}
                />
                <Slider
                  type="range"
                  period="day"
                  value={data.cases_minmax}
                  data={cases.timeseries.x}
                  onChange={(e: any) => setData("cases_minmax", e)}
                />
              </>
            )}
          </SliderProvider>
          <p className="text-dim mt-6 text-xs">
            {t("cases_source", { date: day(cases.official_until) })}
            {cases.gaps.length > 0 &&
              ` ${t("cases_gaps", { gaps: cases.gaps.map(g => `${day(g.from)} – ${day(g.to)}`).join("; ") })}`}
          </p>

          <div className="mt-10">
            {cases.areas.level === "state" ? (
              <>
                <p className="mb-3 text-sm font-medium">
                  {t("cases_by_state", { date: day(cases.data_as_of) })}
                </p>
                <Ranked
                  color={CASES_COLOR}
                  head={[t("state"), t("last_28d"), t("last_7d"), t("per_100k")]}
                  rows={cases.areas.rows.map(r => ({
                    key: r.code,
                    name: stateLink(r.code, r.name),
                    values: [r.d28, r.d7, r.rate28.toFixed(1)],
                  }))}
                />
              </>
            ) : cases.areas.rows.length > 0 ? (
              <>
                <p className="mb-1 text-sm font-medium">{t("cases_by_district")}</p>
                <p className="text-dim mb-3 text-xs">
                  {t("cases_by_district_note", {
                    from: day(cases.areas.week.from),
                    to: day(cases.areas.week.to),
                    since: day(cases.areas.since),
                  })}
                </p>
                <Ranked
                  color={CASES_COLOR}
                  head={[t("district"), t("last_4w"), t("last_week"), t("since_2024")]}
                  rows={cases.areas.rows.map(r => ({
                    key: r.name,
                    name: r.name === "Unknown" ? t("unknown") : r.name,
                    values: [r.w4, r.w1, r.total],
                  }))}
                />
              </>
            ) : (
              <p className="text-dim text-sm">{t("district_pending")}</p>
            )}
          </div>
        </Section>

        {/* Vaccination */}
        <Section
          title={t("vax_header", { state })}
          description={t("vax_desc", { date: day(vax.switch_date) })}
          date={`${vax.data_as_of} 23:59`}
          menu={
            <Segmented
              options={[
                { label: t("view_daily"), value: "daily" },
                { label: t("view_cumul"), value: "cumul" },
              ]}
              value={data.vax_view}
              onChange={v => setData("vax_view", v)}
            />
          }
        >
          <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Stat label={t("vax_total")} value={n(vax.stats.total)} color={VAX_COLOR} />
            <Stat
              label={t("vax_since", { date: day(vax.switch_date) })}
              value={n(vax.stats.since_switch)}
            />
            <Stat
              label={t("vax_d28")}
              value={n(vax.stats.d28)}
              sub={t("ending", { date: day(vax.data_as_of) })}
            />
          </div>

          <SliderProvider>
            {play => (
              <>
                <Timeseries
                  key={data.vax_view}
                  id="covid-vax"
                  className="h-[350px]"
                  title={t(cumulative ? "vax_chart_cumul" : "vax_chart_daily")}
                  enableAnimation={!play}
                  data={{
                    labels: vax.timeseries.x.slice(v0, v1 + 1),
                    datasets: cumulative
                      ? [
                          {
                            type: "line",
                            label: t("vax_cumul"),
                            data: vax.timeseries.cumul.slice(v0, v1 + 1),
                            borderColor: VAX_COLOR,
                            backgroundColor: `${VAX_COLOR}1A`,
                            borderWidth: 1.5,
                            fill: true,
                          },
                        ]
                      : [
                          {
                            type: "line",
                            label: t("avg_7d"),
                            data: vax.timeseries.line.slice(v0, v1 + 1),
                            borderColor: VAX_COLOR,
                            borderWidth: 1.5,
                          },
                          {
                            type: "bar",
                            label: t("vax_daily"),
                            data: vax.timeseries.daily.slice(v0, v1 + 1),
                            backgroundColor: `${VAX_COLOR}40`,
                          },
                        ],
                  }}
                />
                <Slider
                  type="range"
                  period="day"
                  value={data.vax_minmax}
                  data={vax.timeseries.x}
                  onChange={(e: any) => setData("vax_minmax", e)}
                />
              </>
            )}
          </SliderProvider>

          <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-2">
            <div>
              <p className="mb-1 text-sm font-medium">
                {t(national ? "coverage_title" : "coverage_title_state", { state })}
              </p>
              <p className="text-dim mb-4 text-xs">
                {t(national ? "coverage_note" : "coverage_note_state", {
                  date: day(vax.coverage.as_of),
                })}
              </p>
              <div className="space-y-4">
                {COVERAGE.map(k => {
                  const { total, perc } = vax.coverage[k];
                  return (
                    <div key={k}>
                      <div className="mb-1 flex items-baseline justify-between text-sm">
                        <span>{t(`dose.${k}`)}</span>
                        <span className="tabular-nums">
                          {perc !== null && (
                            <span className="font-semibold">{perc.toFixed(1)}% · </span>
                          )}
                          <span className={perc === null ? "font-semibold" : "text-dim"}>
                            {n(total)}
                          </span>
                        </span>
                      </div>
                      <div className="bg-washed dark:bg-washed-dark h-2.5 w-full overflow-hidden rounded-full">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${perc !== null ? Math.min(100, perc) : (100 * total) / coverageMax}%`,
                            backgroundColor: VAX_COLOR,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-3 text-sm font-medium">
                {t(vax.areas.level === "state" ? "vax_by_state" : "vax_by_district")}
              </p>
              {vax.areas.level === "state" ? (
                <Ranked
                  color={VAX_COLOR}
                  head={[
                    t("state"),
                    t("vax_cumul"),
                    t("since_switch_col", { date: day(vax.switch_date) }),
                    t("last_28d"),
                  ]}
                  rows={vax.areas.rows.map(r => ({
                    key: r.code,
                    name: stateLink(r.code, r.name),
                    values: [r.cumul, r.since_switch, r.d28],
                  }))}
                />
              ) : (
                <Ranked
                  color={VAX_COLOR}
                  head={[
                    t("district"),
                    t("vax_cumul"),
                    t("since_switch_col", { date: day(vax.switch_date) }),
                    t("last_28d"),
                  ]}
                  rows={vax.areas.rows.map(r => ({
                    key: r.name,
                    name: r.name === "Unknown" ? t("unknown") : r.name,
                    values: [r.cumul, r.since_switch, r.d28],
                  }))}
                />
              )}
            </div>
          </div>
        </Section>

        {/* What is no longer collected */}
        <Section title={t("archive_header")} description={t("archive_desc")}>
          <ul className="grid grid-cols-1 gap-x-10 gap-y-2 text-sm md:grid-cols-2">
            {ARCHIVED.map(a => (
              <li
                key={a.key}
                className="border-outline/60 dark:border-washed-dark/60 flex justify-between border-b py-2"
              >
                <span>{t(`archived.${a.key}`)}</span>
                <span className="text-dim tabular-nums">
                  {t("final_data", { date: day(a.until) })}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm">
            <a
              href={ARCHIVE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              {t("archive_link")}
            </a>
          </p>
        </Section>
      </Container>
    </>
  );
};

export default COVID19Dashboard;
