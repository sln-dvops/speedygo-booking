
import { NextRequest, NextResponse } from "next/server"

const ONEMAP_BASE_URL = "https://www.onemap.gov.sg"

let cachedToken: string | null = null
let tokenExpiry = 0
let pendingToken: Promise<string> | null = null

async function getAccessToken(): Promise<string> {
  // Reuse token until 5 minutes before expiry
  if (cachedToken && Date.now() < tokenExpiry - 300_000) {
    return cachedToken
  }

  // Avoid simultaneous authentication requests
  if (pendingToken) return pendingToken

  pendingToken = (async () => {
    const email = process.env.ONEMAP_EMAIL
    const password = process.env.ONEMAP_PASSWORD

    if (!email || !password) {
      throw new Error("OneMap credentials are missing")
    }

    const res = await fetch(
      `${ONEMAP_BASE_URL}/api/auth/post/getToken`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      }
    )

    if (!res.ok) {
      throw new Error(`OneMap authentication failed: ${res.status}`)
    }

    const data = await res.json()
    const expiry = Number(data.expiry_timestamp) * 1000

    if (
      !data.access_token ||
      !Number.isFinite(expiry) ||
      expiry <= Date.now()
    ) {
      throw new Error("OneMap returned an invalid token")
    }

    cachedToken = data.access_token
    tokenExpiry = expiry

    return data.access_token as string
  })()

  try {
    return await pendingToken
  } finally {
    pendingToken = null
  }
}

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q")?.trim()

  if (!query || query.length < 3 || query.length > 200) {
    return NextResponse.json({ results: [] })
  }

  try {
    const params = new URLSearchParams({
      searchVal: query,
      returnGeom: "N",
      getAddrDetails: "Y",
      pageNum: "1",
    })

    const url =
      `${ONEMAP_BASE_URL}/api/common/elastic/search?${params}`

    async function search(token: string) {
      const res = await fetch(url, {
        headers: {
          Authorization: token,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      })

      const data = await res.json().catch(() => null)

      return { res, data }
    }

    let token = await getAccessToken()
    let { res, data } = await search(token)

    // Renew token and retry once if authentication fails
    if (
      res.status === 401 ||
      /token.*(expired|invalid|missing)/i.test(
        String(data?.error ?? "")
      )
    ) {
      if (cachedToken === token) {
        cachedToken = null
        tokenExpiry = 0
      }

      token = await getAccessToken()
      ;({ res, data } = await search(token))
    }

    if (!res.ok || !data || data.error) {
      console.error("OneMap search failed:", res.status)

      return NextResponse.json(
        { error: "Address search failed", results: [] },
        { status: res.status === 429 ? 429 : 502 }
      )
    }

    return NextResponse.json(data)
  } catch (error) {
    console.error("OneMap API error:", error)

    return NextResponse.json(
      { error: "Address search unavailable", results: [] },
      { status: 500 }
    )
  }
}
