import { Link } from "react-router";
import { TextPage } from "../../components/TextPage";
import { SUPPORT_EMAIL } from "../../links";

const MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Delete my account")}`;

/**
 * The public account deletion URL Google Play requires in the app's Data safety
 * form. It has to name the app, give the steps, and say what is deleted or kept
 * and for how long; keep that in step with Support and Privacy.
 */
export function DeleteAccount() {
  return (
    <TextPage title="Delete your wravel account">
      <p>
        If you'd rather not delete your wravel account through the app, you can ask us to
        delete it by email:
      </p>
      <ol>
        <li>
          Email <a href={MAILTO}>{SUPPORT_EMAIL}</a> from the address on your account, with
          the subject "Delete my account".
        </li>
        <li>
          If you organize trips that other people are on, we'll confirm with you whether to
          hand them over or remove them.
        </li>
        <li>We'll delete your account within 30 days.</li>
      </ol>

      <h2>What gets deleted</h2>
      <p>
        Your account data and the trips you own, including the emails and screenshots imported
        into them, except trips handed over to someone else.
      </p>

      <h2>What we keep</h2>
      <p>
        Records we're required to keep, such as purchase history, for as long as the law
        requires. See our <Link to="/privacy">privacy policy</Link> for more.
      </p>
    </TextPage>
  );
}
