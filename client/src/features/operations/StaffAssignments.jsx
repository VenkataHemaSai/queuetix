import { useRef, useState } from "react";
import { Button, Field, Notification } from "../../design/components.jsx";
import { Failure } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";

export function StaffAssignments({ id }) {
  const { request } = useSession();
  const [staffId, setStaffId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(null);
  const pending = useRef(false);

  async function change(submit) {
    submit.preventDefault();
    if (pending.current) return;
    const account = staffId.trim();
    const revoke = submit.nativeEvent.submitter?.value === "revoke";
    setMessage("");
    setError(null);
    if (!/^[a-f\d]{24}$/i.test(account)) {
      setError(new Error("Enter the staff account's 24-character ID."));
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      await request("/operations/events/" + id + "/staff/" + account, {
        method: revoke ? "DELETE" : "PUT",
      });
      setMessage(
        revoke
          ? "Staff access removed for this event."
          : "Staff access confirmed for this event.",
      );
    } catch (failure) {
      setError(failure);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="ops-panel" aria-labelledby="staff-access-heading">
      <h2 id="staff-access-heading">Staff access</h2>
      <p className="support">
        Assign or remove an existing staff account for this event. Staff can
        find their ID on the scanner page.
      </p>
      <form className="ops-form" onSubmit={change}>
        <Field
          label="Staff account ID"
          value={staffId}
          onChange={(e) => setStaffId(e.target.value)}
          required
          maxLength={24}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
        />
        <div className="actions">
          <Button type="submit" busy={busy}>
            Assign staff
          </Button>
          <Button
            type="submit"
            variant="secondary"
            value="revoke"
            disabled={busy}
          >
            Remove access
          </Button>
        </div>
      </form>
      {message && <Notification tone="success">{message}</Notification>}
      {error && <Failure error={error} />}
    </section>
  );
}
