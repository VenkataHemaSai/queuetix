import { Heading } from "../../design/components.jsx";
import "./operations.css";

export function ManagementPage({
  title,
  description,
  action,
  children,
  className = "",
}) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className={"shell product-page ops-page " + className}
    >
      <Heading description={description} action={action}>
        {title}
      </Heading>
      {children}
    </main>
  );
}

export function MetricStrip({ items }) {
  return (
    <dl className="ops-kpis">
      {items.map((item) => {
        const [label, value, Icon] = item;
        return (
          <div key={label}>
            <dt>
              <span className="ops-kpi-icon" aria-hidden="true">
                <Icon size={21} />
              </span>
              {label}
            </dt>
            <dd>{value == null ? "Unavailable" : value.toLocaleString()}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function Measurements({ items }) {
  return (
    <dl className="ops-readings">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className={value == null ? "ops-unavailable" : undefined}>
            {value ?? "Unavailable"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function SeatDistribution({ items }) {
  const complete = items.every(
    ([, count]) => Number.isInteger(count) && count >= 0,
  );
  const total = complete ? items.reduce((sum, [, count]) => sum + count, 0) : 0;
  return (
    <>
      {total > 0 && (
        <div className="ops-stock-bar" aria-hidden="true">
          {items.map(
            ([label, count, tone]) =>
              count > 0 && (
                <span
                  key={label}
                  data-tone={tone}
                  style={{ flexGrow: count }}
                />
              ),
          )}
        </div>
      )}
      <dl className="ops-stock-values">
        {items.map(([label, count, tone]) => (
          <div key={label}>
            <dt>
              <span aria-hidden="true" data-tone={tone} />
              {label}
            </dt>
            <dd>{count ?? "Unavailable"}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
