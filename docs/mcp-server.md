# PyIntel Vitalis MCP Server

The `pyintel-vitalis` Cloudflare Worker includes a built-in, read-only **MCP (Model Context Protocol)** Streamable HTTP server at:

- **MCP Endpoint:** `https://vitalis.pyintel.cc/mcp`
- **OAuth Protected Resource Metadata (RFC 9728):** `https://vitalis.pyintel.cc/.well-known/oauth-protected-resource`

## Authentication

All requests to `POST /mcp` must be authorized using one of the existing PyIntel auth mechanisms:

1. **PyIntel API Key:** `X-API-Key: pyk_live_...` or `Authorization: Bearer pyk_live_...`
2. **Casdoor / PyIntel OAuth Bearer Token:** `Authorization: Bearer <access_token>`
3. **Vitalis Session Token:** `Authorization: Bearer vsess_...`
4. **Same-site PyIntel SSO Cookie** (for browser-based clients on `*.pyintel.cc`)

Unauthenticated requests receive HTTP `401` with a `WWW-Authenticate` header referencing the RFC 9728 metadata document pointing to `https://auth.pyintel.cc`.

## Connecting Agents & Swarm

Any MCP-compatible client (including Antigravity and Swarm workers, which inherit configured MCP servers) can connect to the remote endpoint:

```json
{
  "mcpServers": {
    "pyintel-vitalis": {
      "url": "https://vitalis.pyintel.cc/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_PYINTEL_TOKEN_OR_API_KEY"
      }
    }
  }
}
```

For local testing against `npm run dev:worker`, replace the URL with `http://127.0.0.1:8787/mcp`.

## Capabilities

### Tools (all read-only)
| Tool | Description |
| --- | --- |
| `vitalis_get_overview` | Profile summary, latest measurement/BMI, record counts, and sync metadata. |
| `vitalis_get_measurements` | Body measurements (weight, height, BMI, resting HR, waist, body fat %). |
| `vitalis_get_regional_biometrics` | Current regional biometrics and optional `regionalHistory`. |
| `vitalis_get_workouts` | Workout set logs with `zone`, `since`, `limit` filters and total volume. |
| `vitalis_get_nutrition` | Nutrition config/targets, food logs, and daily macro totals. |
| `vitalis_get_labs` | Lab reports and biomarkers with `category`, `flag`, `since`, `limit` filters. |
| `vitalis_get_goals_and_habits` | Goal milestones and recent daily habit logs. |
| `vitalis_get_scan_metadata` | Scan metadata only (never returns raw photos or encrypted blobs). |
| `vitalis_get_profile` | Full sanitized profile (strips `privacyPinHash`, `deletedIds`, and `data:image/` URLs). |

### Resources
- `vitalis://profile/overview`
- `vitalis://profile/measurements`
- `vitalis://profile/regional`
- `vitalis://profile/workouts`
- `vitalis://profile/nutrition`
- `vitalis://profile/labs`
- `vitalis://profile/goals`
- `vitalis://profile/scans`

### Prompts
- `health-briefing`: Builds a focused, read-only health summary prompt from live Vitalis data.
- `swarm-health-handoff`: Assembles a scoped multi-agent handoff splitting biometrics, workouts, nutrition, and labs across Swarm workers.

## Security Guarantees
- **Read-only:** No write or delete tools are exposed.
- **No sensitive leaks:** `privacyPinHash`, `deletedIds`, and raw `data:image/` scan URLs are recursively stripped.
- **Rate-limited:** `/mcp` enforces per-IP rate limiting (120 requests/minute).
- **Body cap:** Requests larger than 256 KB return `413 Payload Too Large`.

## Deploy

```bash
npm test && npm run lint && npm run build
npx wrangler deploy
```
