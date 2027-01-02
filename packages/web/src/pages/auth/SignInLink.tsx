// SPDX-License-Identifier: MIT
/**
 * Signing in with a link sent by email (`/signin/link?token=`). It asks for a click first,
 * so a mail scanner that opens links doesn't use up the one-time link.
 */
import { canonicalLanguageTag } from "@quaso/core";
import { Button } from "@quaso/design-system";
import { ButtonLink } from "../../components/Button.tsx";
import { ErrorMessage } from "../../components/ErrorMessage.tsx";
import { useToast } from "../../components/Toast.tsx";
import { isApiError, signInWithLink } from "../../lib/api.ts";
import { useMutation } from "../../lib/data.ts";
import { href, safeNext, useRoute } from "../../lib/router.tsx";
import { useSession } from "../../lib/session.tsx";
import { AuthCard, NoAccounts } from "./AuthCard.tsx";

const EMAIL_JOIN = "quaso:email-join";

// Mail apps often open another tab. Keep only the language for the link's one-hour lifetime.
export function rememberEmailJoin(next: string) {
  try {
    const url = new URL(next, location.origin);
    const join = url.pathname === "/" && url.searchParams.get("join");
    localStorage.removeItem(EMAIL_JOIN);
    if (!join || (join !== "team" && !canonicalLanguageTag(join))) return;
    localStorage.setItem(EMAIL_JOIN, JSON.stringify({ join, expires: Date.now() + 60 * 60_000 }));
  } catch {
    // Signing in also works when storage is disabled.
  }
}

function takeEmailJoin() {
  try {
    const saved = localStorage.getItem(EMAIL_JOIN);
    if (!saved) return "/";
    localStorage.removeItem(EMAIL_JOIN);
    const { join, expires } = JSON.parse(saved);
    if (expires > Date.now() && typeof join === "string") return href("/", { join });
  } catch {
    // Fall back to the home page.
  }
  return "/";
}

export function SignInLink() {
  const session = useSession();
  const toast = useToast();
  const { query, navigate } = useRoute();
  const token = query.token ?? "";
  const mutation = useMutation(signInWithLink, {
    onSuccess: async () => {
      await session.refresh();
      toast.show("Signed in.");
      const join = takeEmailJoin();
      navigate(safeNext(query.next ?? join), { replace: true });
    },
  });

  return (
    <AuthCard title="Sign in with a link">
      <NoAccounts />
      {token === "" ? (
        <p>This link has no token. Open the whole link from the email.</p>
      ) : (
        <>
          {mutation.error !== undefined &&
            (isApiError(mutation.error, "forbidden") ? (
              <div className="notice notice-error" role="alert">
                <div className="notice-body">
                  <p>{mutation.error.message}</p>
                  <ButtonLink to="/forgot-password" size="small" variant="primary">
                    Reset password
                  </ButtonLink>
                </div>
              </div>
            ) : (
              <ErrorMessage error={mutation.error} />
            ))}
          <p>This link signs you in once, for a short while.</p>
          <Button
            variant="primary"
            className="btn-block"
            busy={mutation.pending}
            onClick={() => mutation.run({ token }).catch(() => {})}
          >
            Sign in
          </Button>
        </>
      )}
    </AuthCard>
  );
}
