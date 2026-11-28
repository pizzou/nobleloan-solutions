"use client";

import { Fragment, useEffect, useState } from "react";
import { get } from "@/services/api";

interface AuditEntry {
  id: number;
  timestamp: string;
  actor?: string;
  action: string;
  module?: string;
  entityType?: string;
  entityId?: string;
  description?: string;
  ipAddress?: string;
  location?: string;
  device?: string;
  deviceLabel?: string;
  operatingSystem?: string;
  browser?: string;
}

interface AuditPageData {
  entries: AuditEntry[];
  page: number;
  size: number;
  totalPages: number;
  totalEntries: number;
}

const pageSizes = [25, 50, 100];
const buttonClass = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-50";

export default function AuditPage() {
  const [data, setData] = useState<AuditPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setExpanded(null);
    void get("/audit/entries", { params: { page, size, search }, signal: controller.signal })
      .then((result: AuditPageData) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setData(null);
        setError(failure instanceof Error ? failure.message : "Could not load the audit log.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, size, search, retry]);

  return (
    <section className="min-w-0 space-y-5">
      <header className="rounded-xl border-t-4 border-[#F4C430] bg-[#0B1F3A] p-5 text-white">
        <h1 className="text-2xl font-semibold">Audit Log</h1>
        <p className="mt-1 text-sm text-slate-200">See who performed a recorded action, when it happened, and the available connection details.</p>
      </header>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault();
        setPage(0);
        setSearch(searchInput.trim());
      }}>
        <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium text-slate-800 sm:max-w-md">
          Search audit history
          <input type="search" value={searchInput} maxLength={100} onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Action, user, IP, location or device label"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2" />
        </label>
        <button type="submit" className={buttonClass}>Search</button>
        {search && (
          <button type="button" className={buttonClass} onClick={() => {
            setSearchInput(""); setSearch(""); setPage(0);
          }}>Clear search</button>
        )}
        <label className="grid gap-1 text-sm font-medium text-slate-800">
          Rows per page
          <select value={size} onChange={(event) => { setSize(Number(event.target.value)); setPage(0); }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2">
            {pageSizes.map((option) => <option key={option}>{option}</option>)}
          </select>
        </label>
      </form>
      <p className="text-xs text-slate-600">Times are recorded by the server. Location is approximate when available, and a staff-set label is shown separately from the detected device.</p>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <p role="status" className="p-5 text-sm text-slate-600">Loading audit entries…</p>
        ) : error ? (
          <div className="space-y-3 p-5">
            <p role="alert" className="text-sm text-red-800">{error}</p>
            <button type="button" className={buttonClass} onClick={() => setRetry((value) => value + 1)}>Retry</button>
          </div>
        ) : !data?.entries.length ? (
          <p className="p-5 text-sm text-slate-600">{search ? "No audit entries match your search." : "No audit entries on this page."}</p>
        ) : (
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-700">
              <tr>
                {["Time", "User and action", "Record", "IP and location", "Device", "Details"].map((heading) => (
                  <th key={heading} scope="col" className="px-4 py-3">{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.entries.map((entry) => (
                <Fragment key={entry.id}>
                  <tr>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      <time dateTime={entry.timestamp}>{entry.timestamp.replace("T", " ")}</time>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-950">{entry.actor ?? "System / Public"}</p>
                      <p className="text-xs text-slate-600">{entry.action.replaceAll("_", " ").toLowerCase()}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{entry.module ?? "General"}</p>
                      <p className="text-xs text-slate-600">{[entry.entityType, entry.entityId].filter(Boolean).join(" · ")}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs">{entry.ipAddress ?? "Unavailable"}</p>
                      <p className="text-xs text-slate-600">{entry.location ?? "Location unavailable"}</p>
                    </td>
                    <td className="px-4 py-3">
                      {entry.deviceLabel && (
                        <p className="break-words font-medium text-slate-950">{entry.deviceLabel} <span className="text-xs font-normal text-slate-600">(staff-set)</span></p>
                      )}
                      <p>{entry.device ?? "Device unavailable"}</p>
                      <p className="text-xs text-slate-600">{[entry.operatingSystem, entry.browser].filter(Boolean).join(" · ") || "OS and browser unavailable"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" aria-expanded={expanded === entry.id}
                        aria-label={`Details for audit entry ${entry.id}`}
                        className={buttonClass} onClick={() => setExpanded(expanded === entry.id ? null : entry.id)}>
                        {expanded === entry.id ? "Hide" : "View"}
                      </button>
                    </td>
                  </tr>
                  {expanded === entry.id && (
                    <tr className="bg-slate-50">
                      <td colSpan={6} className="px-4 py-3 text-slate-700">
                        <p className="text-xs font-semibold text-slate-600">Audit entry #{entry.id}</p>
                        <p className="mt-1 break-words">{entry.description || "No additional description was recorded."}</p>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {data && !error && (
        <nav aria-label="Audit pages" className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm text-slate-600">
            {data.totalEntries.toLocaleString()} {data.totalEntries === 1 ? "entry" : "entries"}
            {data.totalPages > 0 && ` · Page ${data.page + 1} of ${data.totalPages}`}
          </p>
          <div className="flex gap-2">
            <button type="button" className={buttonClass} disabled={loading || page === 0}
              onClick={() => setPage((value) => value - 1)}>Previous</button>
            <button type="button" className={buttonClass} disabled={loading || page + 1 >= data.totalPages}
              onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>
        </nav>
      )}
    </section>
  );
}
