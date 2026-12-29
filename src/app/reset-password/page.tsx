
"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/utils/supabase/client"
import { useRouter } from "next/navigation"

export default function ResetPasswordPage() {
  // Supabase removes the single-use code during browser client initialization.
  const [hasRecoveryCode] = useState(() => {
    if (typeof window === "undefined") return false
    const params = new URLSearchParams(window.location.search)
    const fragment = new URLSearchParams(window.location.hash.slice(1))
    return Boolean(params.get("code")) &&
      ![params, fragment].some(p => p.has("error") || p.has("error_code"))
  })
  const [supabase] = useState(() => createClient())
  const router = useRouter()

  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showPasswordRules, setShowPasswordRules] = useState(false)
  const passwordRules = [
    { label: "At least 8 characters", valid: password.length >= 8 },
    { label: "One uppercase letter", valid: /[A-Z]/.test(password) },
    { label: "One lowercase letter", valid: /[a-z]/.test(password) },
    { label: "One number", valid: /[0-9]/.test(password) },
  ]
  const rulesPassed = passwordRules.every(rule => rule.valid)
  const [loading, setLoading] = useState(false)
  const [checking, setChecking] = useState(true)
  const [validSession, setValidSession] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function checkSession() {
      try {
        if (!hasRecoveryCode) return

        // initialize() shares the SDK's pending exchange across Strict Mode runs.
        const { error } = await supabase.auth.initialize()
        // Without the original browser's verifier the SDK skips the exchange
        // and can restore an unrelated session, leaving the code in the URL.
        if (error || new URLSearchParams(window.location.search).has("code")) return

        const { data, error: sessionError } = await supabase.auth.getSession()
        return !sessionError && Boolean(data.session)
      } catch {
        return false
      }
    }

    checkSession().then(valid => {
      if (!active) return
      if (valid) {
        setValidSession(true)
      } else {
        setError(
          "This reset link is invalid or has expired. Request a new link and open it in the same browser you used to request it."
        )
      }
      setChecking(false)
    })
    return () => {
      active = false
    }
  }, [hasRecoveryCode, supabase])

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!validSession) return

    if (!rulesPassed) {
      setShowPasswordRules(true)
      setError("Please meet all four password requirements.")
      return
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.")
      return
    }

    setLoading(true)

    try {
      const { error } = await supabase.auth.updateUser({
        password,
      })

      if (error) {
        setError(error.message)
        return
      }

      await supabase.auth.signOut()
      setSuccess(true)
    } catch {
      setError("Unable to reset password. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-container">
      <div className="logo-wrapper">
        <img
          src="/images/speedylogo.png"
          alt="Company Logo"
        />
      </div>

      <h1>Reset your password</h1>

      {checking ? (
        <p className="subtitle">
          Verifying your reset link...
        </p>
      ) : success ? (
        <div className="auth-form">
          <p className="text-green-600 font-medium text-center">
            Password successfully updated!
          </p>

          <p className="subtitle">
            You can now log in with your new password.
          </p>

          <button onClick={() => router.push("/login")}>
            Back to Login
          </button>
        </div>
      ) : validSession ? (
        <>
          <p className="subtitle">
            Enter your new password below.
          </p>

          <form
            onSubmit={handleReset}
            className="auth-form"
          >
            <input
              type="password"
              placeholder="New password"
              autoComplete="new-password"
              value={password}
              onFocus={() => setShowPasswordRules(true)}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />

            {showPasswordRules && (
              <ul className="password-rules">
                {passwordRules.map(({ label, valid }) => (
                  <li key={label} className={valid ? "valid" : ""}>
                    {label}
                  </li>
                ))}
              </ul>
            )}

            <input
              type="password"
              placeholder="Confirm new password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) =>
                setConfirmPassword(e.target.value)
              }
              minLength={8}
              required
            />

            <button type="submit" disabled={loading || !rulesPassed}>
              {loading ? "Resetting..." : "Reset Password"}
            </button>
          </form>
        </>
      ) : (
        <div className="auth-form">
          <button
            onClick={() => router.push("/forgot-password")}
          >
            Request New Reset Link
          </button>
        </div>
      )}

      {error && <p className="error">{error}</p>}
    </div>
  )
}

