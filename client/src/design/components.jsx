import { useId } from "react";
import { Link } from "react-router-dom";

export function Button({
  variant = "primary",
  className = "",
  to,
  children,
  busy = false,
  disabled = false,
  type = "button",
  ref,
  ...props
}) {
  const style = "qt-button qt-button-" + variant + " " + className;
  if (to && !disabled && !busy)
    return (
      <Link ref={ref} to={to} className={style} {...props}>
        {children}
      </Link>
    );
  return (
    <button
      ref={ref}
      type={type}
      className={style}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {children}
    </button>
  );
}
export function IconButton({ label, children, ...props }) {
  return (
    <Button
      aria-label={label}
      variant="plain"
      {...props}
      className={"qt-icon-button " + (props.className ?? "")}
    >
      {children}
    </Button>
  );
}
export function Field({
  label,
  id,
  error,
  hint,
  as = "input",
  children,
  className = "",
  ...props
}) {
  const generated = useId(),
    inputId = id ?? generated,
    description = error ?? hint;
  const Control = { input: "input", select: "select", textarea: "textarea" }[
    as
  ];
  return (
    <div className={"qt-field " + className}>
      <label htmlFor={inputId}>{label}</label>
      <Control
        {...props}
        id={inputId}
        className="qt-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={description ? inputId + "-description" : undefined}
      >
        {children}
      </Control>
      {description && (
        <p
          id={inputId + "-description"}
          className={error ? "qt-field-error" : "qt-muted"}
        >
          {description}
        </p>
      )}
    </div>
  );
}
export function Choice({ label, type = "checkbox", ...props }) {
  return (
    <label className="qt-choice">
      <input {...props} type={type} />
      <span>{label}</span>
    </label>
  );
}
export function Container({ children, className = "", ...props }) {
  return (
    <div className={"qt-container " + className} {...props}>
      {children}
    </div>
  );
}
export function Heading({ level = 1, id, children, description, action }) {
  const Tag = "h" + level;
  return (
    <div className="qt-heading">
      <div>
        <Tag id={id}>{children}</Tag>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}
export function Badge({ tone = "neutral", children }) {
  return <span className={"qt-badge qt-badge-" + tone}>{children}</span>;
}
export function Card({ as = "article", className = "", children, ...props }) {
  const Tag = as;
  return (
    <Tag className={"qt-card " + className} {...props}>
      {children}
    </Tag>
  );
}
export function Skeleton({ className = "" }) {
  return <div aria-hidden="true" className={"qt-skeleton " + className} />;
}
export function Notification({ tone = "info", children }) {
  return (
    <div
      className={"qt-notice qt-notice-" + tone}
      role={tone === "error" ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
export function Breadcrumbs({ items }) {
  return (
    <nav className="qt-breadcrumbs" aria-label="Breadcrumb">
      <ol>
        {items.map(({ label, to }, i) => (
          <li key={label}>
            {i === items.length - 1 ? (
              <span aria-current="page">{label}</span>
            ) : (
              <Link to={to}>{label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
