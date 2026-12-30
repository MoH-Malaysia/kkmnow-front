import { routes } from "@lib/routes";
import {
  AgencyBadge,
  Container,
  Dropdown,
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
import { FunctionComponent, ReactNode, useMemo } from "react";

/**
 * COVID-19 Dashboard: cases and vaccinations, the two streams still collected, for Malaysia, a
 * state (the page) or a district (the picker). Everything else is archived (see the footnote).
 */

const Timeseries = dynamic(() => import("datagovmy-ui/charts/timeseries"), { ssr: false });
const Choropleth = dynamic(() => import("datagovmy-ui/charts/choropleth"), { ssr: false });

const CASES_COLOR = "#DC2626";
const VAX_COLOR = "#2563EB";
const COVERAGE = ["partial", "full", "booster", "booster2"] as const;
const ARCHIVE_URL = "https://github.com/MoH-Malaysia/covid19-public";
/** The map spells one district differently from the data. */
const MAP_NAME: Record<string, string> = { "Larut Dan Matang": "Larut dan Matang" };

/** Running total; a day, week or month without data adds nothing. */
const running = (xs: (number | null)[]) => {
  let sum = 0;
  return xs.map(v => (sum += v ?? 0));
};

type DayValue = { date: string; value: number | null };
type Range = { from: string; to: string };
/** perc is null below national level: doses are counted where they were given, not where people live */
type Dose = { total: number; perc: number | null };
type AreaSeries = { x: number[]; gaps?: Range[]; series: Record<string, (number | null)[]> };
type Area = { key?: string; name: string; state?: string | null; code: string | null };
type CaseArea = Area & { w1: number; w4: number; rate: number | null; total?: number };
type VaxArea = Area & { cumul: number; d28: number; since_switch: number; cov: number[] };
type Level = "state" | "district";

export interface COVID19Props {
  last_updated: string;
  params: { state: string };
  /** source files the build could not load; the page then stops at the published series */
  pending: string[];
  cases: {
    data_as_of: string;
    official_until: string;
    timeseries: { x: number[]; cases: (number | null)[]; line: (number | null)[] };
    gaps: Range[];
    stats: { latest: DayValue; d7: number; d28: number; days_28: number; total: number };
    areas: {
      week: Range;
      four_weeks: Range;
      since: string;
      states?: CaseArea[];
      districts: CaseArea[];
      weekly: AreaSeries;
    };
  };
  vax: {
    data_as_of: string;
    switch_date: string;
    timeseries: { x: number[]; daily: number[]; line: (number | null)[]; cumul: number[] };
    stats: { total: number; since_switch: number; d28: number; latest: DayValue };
    coverage: { as_of: string; population: number } & Record<(typeof COVERAGE)[number], Dose>;
    areas: { states?: VaxArea[]; districts: VaxArea[]; monthly: AreaSeries };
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
  <div className="border-outline dark:border-washed-dark inline-flex shrink-0 rounded-full border p-0.5 text-sm">
    {options.map(o => (
      <button
        key={o.value}
        onClick={() => onChange(o.value)}
        className={`whitespace-nowrap rounded-full px-3 py-1 transition ${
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

type RankedRow = {
  key: string;
  name: ReactNode;
  sub?: string | null;
  values: (number | string)[];
  active?: boolean;
  onClick?: () => void;
};

/** Ranked rows with a bar for the first number column. A row with onClick selects that area. */
const Ranked: FunctionComponent<{
  head: string[];
  rows: RankedRow[];
  color: string;
  scroll?: boolean;
}> = ({ head, rows, color, scroll }) => {
  const max = Math.max(...rows.map(r => Number(r.values[0]) || 0), 1);
  return (
    <div className={`overflow-x-auto ${scroll ? "max-h-[520px] overflow-y-auto" : ""}`}>
      <table className="w-full min-w-[440px] text-sm">
        <thead className="dark:bg-black sticky top-0 z-10 bg-white">
          <tr className="text-dim text-left text-xs">
            {head.map((h, i) => (
              <th
                key={h}
                className={`border-outline dark:border-washed-dark border-b py-2 font-medium ${
                  i > 0 ? "pl-4 text-right" : ""
                } ${i === 1 ? "w-2/5" : ""}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr
              key={r.key}
              onClick={r.onClick}
              className={`border-outline/60 dark:border-washed-dark/60 border-b ${
                r.onClick ? "hover:bg-washed dark:hover:bg-washed-dark cursor-pointer" : ""
              } ${r.active ? "bg-washed dark:bg-washed-dark" : ""}`}
            >
              <td className="py-2 pl-1 font-medium">
                {r.name}
                {r.sub && <span className="text-dim ml-1.5 text-xs font-normal">{r.sub}</span>}
              </td>
              {r.values.map((v, i) => (
                <td key={i} className="py-2 pl-4 pr-1 text-right tabular-nums">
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
  const national = params.state === "mys";
  const day = (d: string) => toDate(d, "d MMM yyyy", i18n.language);
  const range = (r: Range) => `${toDate(r.from, "d MMM", i18n.language)} – ${day(r.to)}`;
  const n = (v: number | null | undefined) =>
    v === null || v === undefined ? "–" : numFormat(v, "standard");
  const rate = (v: number | null) => (v === null ? "–" : v.toFixed(1));
  const last = (xs: number[]) => Math.max(0, xs.length - 1);

  const { data, setData } = useData({
    district: null,
    cases_level: "state",
    vax_level: "state",
    cases_minmax: [0, last(cases.timeseries.x)],
    cases_weekly_minmax: [0, last(cases.areas.weekly.x)],
    vax_minmax: [0, last(vax.timeseries.x)],
    vax_monthly_minmax: [0, last(vax.areas.monthly.x)],
    cases_view: "daily",
    vax_view: "daily",
  });
  const casesCumulative = data.cases_view === "cumul";
  const cumulative = data.vax_view === "cumul";

  // The district in view, if one is picked. Both sections follow it.
  const cDistrict = cases.areas.districts.find(d => d.key === data.district);
  const vDistrict = vax.areas.districts.find(d => d.key === data.district);
  const label = (d: Area) => (d.code === null ? t("unknown") : d.name);
  const withState = (d: Area) =>
    national && d.state && d.state !== d.name ? `${d.name}, ${d.state}` : label(d);
  const picked = cDistrict ?? vDistrict;
  const area = picked ? withState(picked) : CountryAndStates[params.state];

  const districtOptions = useMemo(
    () =>
      cases.areas.districts
        .filter(d => d.code !== null && d.key)
        .map(d => ({ label: withState(d), value: d.key as string }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [cases.areas.districts, national]
  );
  const pick = (key: string | null, anchor?: string) => {
    setData("district", key);
    if (anchor) document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth" });
  };
  const districtPicker = districtOptions.length > 1 && (
    <Dropdown
      anchor="right"
      width="w-full md:w-64"
      placeholder={t("all_districts")}
      options={districtOptions}
      selected={districtOptions.find(o => o.value === data.district)}
      onChange={(o?: { value: string }) => pick(o ? o.value : null)}
      enableSearch
      enableClear
    />
  );

  // Charts: the area's daily series, or the picked district's weekly cases / monthly doses.
  const [c0, c1] = data.cases_minmax;
  const [w0, w1] = data.cases_weekly_minmax;
  const [v0, v1] = data.vax_minmax;
  const [m0, m1] = data.vax_monthly_minmax;
  const weekly = cDistrict?.key ? cases.areas.weekly.series[cDistrict.key] : undefined;
  const gaps = weekly ? cases.areas.weekly.gaps ?? [] : cases.gaps;
  const monthly = vDistrict?.key ? vax.areas.monthly.series[vDistrict.key] : undefined;
  const monthlyCumul = useMemo(() => running(monthly ?? []), [monthly]);
  const weeklyCumul = useMemo(() => running(weekly ?? []), [weekly]);
  const casesCumul = useMemo(() => running(cases.timeseries.cases), [cases.timeseries.cases]);
  /** The same two views on both charts: per period, or the running total. */
  const viewSwitch = (key: "cases_view" | "vax_view", period: string) => (
    <Segmented
      options={[
        { label: t(period), value: "daily" },
        { label: t("view_cumul"), value: "cumul" },
      ]}
      value={data[key]}
      onChange={v => setData(key, v)}
    />
  );

  // Breakdown tables: states only exist on the Malaysia page.
  const casesLevel: Level = national ? data.cases_level : "district";
  const vaxLevel: Level = national ? data.vax_level : "district";
  const levels = [
    { label: t("by_state"), value: "state" },
    { label: t("by_district"), value: "district" },
  ];
  const stateLink = (r: Area) => (
    <Link href={`${routes.COVID_19}/${r.code}`} className="hover:underline">
      {r.name}
    </Link>
  );
  const caseRows: RankedRow[] =
    casesLevel === "state"
      ? (cases.areas.states ?? []).map(r => ({
          key: r.code as string,
          name: stateLink(r),
          values: [r.w4, r.w1, rate(r.rate)],
        }))
      : cases.areas.districts.map(r => ({
          key: r.key as string,
          name: label(r),
          sub: national && r.state !== r.name ? r.state : null,
          values: national ? [r.w4, r.w1, rate(r.rate)] : [r.w4, r.w1, rate(r.rate), r.total ?? 0],
          active: r.key === data.district,
          onClick: r.code ? () => pick(r.key as string, "covid-cases") : undefined,
        }));
  const vaxRows: RankedRow[] =
    vaxLevel === "state"
      ? (vax.areas.states ?? []).map(r => ({
          key: r.code as string,
          name: stateLink(r),
          values: [r.cumul, r.since_switch, r.d28],
        }))
      : vax.areas.districts.map(r => ({
          key: r.key as string,
          name: label(r),
          sub: national && r.state !== r.name ? r.state : null,
          values: [r.cumul, r.since_switch, r.d28],
          active: r.key === data.district,
          onClick: r.code ? () => pick(r.key as string, "covid-vax") : undefined,
        }));
  const mapRows = (
    casesLevel === "state" ? cases.areas.states ?? [] : cases.areas.districts
  ).filter(r => r.code !== null);

  // Coverage by dose: a share of the population for Malaysia, counts below that.
  const coverage: Dose[] = COVERAGE.map((k, i) =>
    vDistrict ? { total: vDistrict.cov[i], perc: null } : vax.coverage[k]
  );
  const coverageMax = Math.max(...coverage.map(c => c.total), 1);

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
        <div id="covid-cases" className="scroll-mt-20">
          <Section
            title={t("cases_header", { area })}
            description={t(cDistrict ? "cases_desc_district" : "cases_desc", {
              since: day(cases.areas.since),
            })}
            date={`${cases.data_as_of} 23:59`}
            menu={
              <>
                {districtPicker}
                {viewSwitch("cases_view", cDistrict ? "view_weekly" : "view_daily")}
              </>
            }
          >
            {cDistrict ? (
              <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Stat
                  label={t("last_week")}
                  value={n(cDistrict.w1)}
                  sub={range(cases.areas.week)}
                  color={CASES_COLOR}
                />
                <Stat
                  label={t("last_4w")}
                  value={n(cDistrict.w4)}
                  sub={range(cases.areas.four_weeks)}
                />
                <Stat label={t("per_100k")} value={rate(cDistrict.rate)} sub={t("last_4w")} />
                <Stat
                  label={t("since", { date: day(cases.areas.since) })}
                  value={n(cDistrict.total)}
                />
              </div>
            ) : (
              <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Stat
                  label={t("cases_latest")}
                  value={n(cases.stats.latest.value)}
                  sub={day(cases.stats.latest.date)}
                  color={CASES_COLOR}
                />
                <Stat label={t("last_7d")} value={n(cases.stats.d7)} />
                <Stat
                  label={t("last_28d")}
                  value={n(cases.stats.d28)}
                  sub={
                    cases.stats.days_28 < 28
                      ? t("days_reported", { count: cases.stats.days_28 })
                      : undefined
                  }
                />
                <Stat label={t("cases_total")} value={n(cases.stats.total)} />
              </div>
            )}

            <SliderProvider>
              {play =>
                weekly ? (
                  <>
                    <Timeseries
                      key={`${cDistrict?.key}-${data.cases_view}`}
                      id="covid-cases-weekly"
                      className="h-[350px]"
                      title={t(casesCumulative ? "cases_chart_cumul" : "cases_chart_weekly")}
                      enableAnimation={!play}
                      tooltipFormat="dd MMM yyyy"
                      data={{
                        labels: cases.areas.weekly.x.slice(w0, w1 + 1),
                        datasets: casesCumulative
                          ? [
                              {
                                type: "line",
                                label: t("cases_cumul"),
                                data: weeklyCumul.slice(w0, w1 + 1),
                                borderColor: CASES_COLOR,
                                backgroundColor: `${CASES_COLOR}1A`,
                                borderWidth: 1.5,
                                fill: true,
                              },
                            ]
                          : [
                              {
                                type: "bar",
                                label: t("cases_week"),
                                data: weekly.slice(w0, w1 + 1),
                                backgroundColor: `${CASES_COLOR}B3`,
                              },
                            ],
                      }}
                    />
                    <Slider
                      type="range"
                      period="day"
                      value={data.cases_weekly_minmax}
                      data={cases.areas.weekly.x}
                      onChange={(e: any) => setData("cases_weekly_minmax", e)}
                    />
                  </>
                ) : (
                  <>
                    <Timeseries
                      key={data.cases_view}
                      id="covid-cases"
                      className="h-[350px]"
                      title={t(casesCumulative ? "cases_chart_cumul" : "cases_chart")}
                      enableAnimation={!play}
                      data={{
                        labels: cases.timeseries.x.slice(c0, c1 + 1),
                        datasets: casesCumulative
                          ? [
                              {
                                type: "line",
                                label: t("cases_cumul"),
                                data: casesCumul.slice(c0, c1 + 1),
                                borderColor: CASES_COLOR,
                                backgroundColor: `${CASES_COLOR}1A`,
                                borderWidth: 1.5,
                                fill: true,
                              },
                            ]
                          : [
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
                )
              }
            </SliderProvider>
            {gaps.length > 0 && (
              <p className="text-dim mt-6 text-xs">
                {t("cases_gaps", { gaps: gaps.map(g => range(g)).join("; ") })}
              </p>
            )}

            {/* Where the cases are */}
            <div className="mt-10">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {t(casesLevel === "state" ? "cases_by_state" : "cases_by_district")}
                  </p>
                  <p className="text-dim text-xs">
                    {t("four_weeks", { range: range(cases.areas.four_weeks) })}
                    {casesLevel === "district" && ` ${t("pick_hint")}`}
                  </p>
                </div>
                {national && (
                  <Segmented
                    options={levels}
                    value={data.cases_level}
                    onChange={v => setData("cases_level", v)}
                  />
                )}
              </div>
              <div className={national ? "grid grid-cols-1 gap-8 lg:grid-cols-2" : ""}>
                <Ranked
                  color={CASES_COLOR}
                  scroll={national && casesLevel === "district"}
                  head={[
                    t(casesLevel),
                    t("last_4w"),
                    t("last_week"),
                    t("per_100k"),
                    ...(national ? [] : [t("since", { date: day(cases.areas.since) })]),
                  ]}
                  rows={caseRows}
                />
                {national && (
                  <div>
                    <Choropleth
                      key={casesLevel}
                      type={casesLevel}
                      color="reds"
                      className="h-[360px] w-full lg:h-[480px]"
                      precision={1}
                      data={{
                        labels: mapRows.map(r => MAP_NAME[r.name] ?? r.name),
                        values: mapRows.map(r => r.rate as number),
                      }}
                    />
                    <p className="text-dim text-center text-xs">{t("map_caption")}</p>
                  </div>
                )}
              </div>
            </div>
          </Section>
        </div>

        {/* Vaccination */}
        <div id="covid-vax" className="scroll-mt-20">
          <Section
            title={t("vax_header", { area })}
            description={t("vax_desc", { date: day(vax.switch_date) })}
            date={`${vax.data_as_of} 23:59`}
            menu={
              <>
                {districtPicker}
                {viewSwitch("vax_view", vDistrict ? "view_monthly" : "view_daily")}
              </>
            }
          >
            <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Stat
                label={t("vax_total")}
                value={n(vDistrict ? vDistrict.cumul : vax.stats.total)}
                color={VAX_COLOR}
              />
              <Stat
                label={t("vax_since", { date: day(vax.switch_date) })}
                value={n(vDistrict ? vDistrict.since_switch : vax.stats.since_switch)}
              />
              <Stat
                label={t("last_28d")}
                value={n(vDistrict ? vDistrict.d28 : vax.stats.d28)}
                sub={t("ending", { date: day(vax.data_as_of) })}
              />
            </div>

            <SliderProvider>
              {play =>
                monthly ? (
                  <>
                    <Timeseries
                      key={`${vDistrict?.key}-${data.vax_view}`}
                      id="covid-vax-monthly"
                      className="h-[350px]"
                      title={t(cumulative ? "vax_chart_cumul" : "vax_chart_monthly")}
                      enableAnimation={!play}
                      interval="month"
                      tooltipFormat="MMM yyyy"
                      data={{
                        labels: vax.areas.monthly.x.slice(m0, m1 + 1),
                        datasets: cumulative
                          ? [
                              {
                                type: "line",
                                label: t("vax_cumul"),
                                data: monthlyCumul.slice(m0, m1 + 1),
                                borderColor: VAX_COLOR,
                                backgroundColor: `${VAX_COLOR}1A`,
                                borderWidth: 1.5,
                                fill: true,
                              },
                            ]
                          : [
                              {
                                type: "bar",
                                label: t("vax_daily"),
                                data: monthly.slice(m0, m1 + 1),
                                backgroundColor: `${VAX_COLOR}B3`,
                              },
                            ],
                      }}
                    />
                    <Slider
                      type="range"
                      period="month"
                      value={data.vax_monthly_minmax}
                      data={vax.areas.monthly.x}
                      onChange={(e: any) => setData("vax_monthly_minmax", e)}
                    />
                  </>
                ) : (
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
                )
              }
            </SliderProvider>

            <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-2">
              <div>
                <p className="font-medium">
                  {t(national && !vDistrict ? "coverage_title" : "coverage_title_area", { area })}
                </p>
                <p className="text-dim mb-4 text-xs">
                  {t(national && !vDistrict ? "coverage_note" : "coverage_note_area", {
                    date: day(vax.coverage.as_of),
                  })}
                </p>
                <div className="space-y-4">
                  {COVERAGE.map((k, i) => {
                    const { total, perc } = coverage[i];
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
                              width: `${
                                perc !== null ? Math.min(100, perc) : (100 * total) / coverageMax
                              }%`,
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
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">
                      {t(vaxLevel === "state" ? "vax_by_state" : "vax_by_district")}
                    </p>
                    {vaxLevel === "district" && (
                      <p className="text-dim text-xs">{t("pick_hint")}</p>
                    )}
                  </div>
                  {national && (
                    <Segmented
                      options={levels}
                      value={data.vax_level}
                      onChange={v => setData("vax_level", v)}
                    />
                  )}
                </div>
                <Ranked
                  color={VAX_COLOR}
                  scroll={vaxLevel === "district"}
                  head={[
                    t(vaxLevel),
                    t("vax_cumul"),
                    t("since", { date: day(vax.switch_date) }),
                    t("last_28d"),
                  ]}
                  rows={vaxRows}
                />
              </div>
            </div>
          </Section>
        </div>

        <p className="text-dim border-outline dark:border-washed-dark border-t py-6 text-sm">
          {t("archive_note")}{" "}
          <a
            href={ARCHIVE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary dark:text-primary-dark hover:underline"
          >
            {t("archive_link")}
          </a>
          .
        </p>
      </Container>
    </>
  );
};

export default COVID19Dashboard;
