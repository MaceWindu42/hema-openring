"use client";

// Settings, Send a report: the optional report to the people who make
// OpenRing. It shows the whole report first, takes the organiser's own
// comments, and sends nothing by itself: the organiser downloads it as a
// file, or opens the project's GitHub form with it filled in, both from
// this browser. The server never sends it. What it holds is worked out in
// src/lib/server/event-report.ts and put in words in src/lib/event-report.ts.
import { useEffect, useMemo, useState } from "react";
import { APP_SHORT_NAME } from "@/lib/app";
import { ApiError, api } from "@/lib/client/api";
import { githubReportUrl, namesInComment, reportFile, reportSections, type EventReport as Report } from "@/lib/event-report";
import type { DeskData } from "@/lib/server/desk";
import { Button, ButtonLink, Card, Disclosure, ErrorState, LoadingState } from "../ui/parts";

const ADDRESS = "/api/desk/report";
const COMMENT_MAX = 4000;

export function EventReport({ data }: { data: DeskData }) {
  const [report, setReport] = useState<Report | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [done, setDone] = useState<string | null>(null);

  // Goes up with each "Try again", which loads the report again.
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const answer = await api<{ report: Report }>(ADDRESS);
        if (!stop) setReport(answer.report);
      } catch (error) {
        if (!stop) setProblem(error instanceof ApiError ? error.message : "The report could not be made. Try again.");
      }
    };
    void load();
    return () => {
      stop = true;
    };
  }, [tries]);

  // Names the comments seem to mention, from the people, clubs and event
  // this desk knows.
  const names = useMemo(() => {
    const people = data.fighters.map((fighter) => fighter.name);
    const clubs = [...new Set(data.fighters.map((fighter) => fighter.club).filter(Boolean))];
    return namesInComment(comment, people, [...clubs, data.tournament.name]);
  }, [comment, data.fighters, data.tournament.name]);

  // For the guide's last step. A failure here never stops the report.
  const noted = () => {
    void api(ADDRESS, { body: { action: "noted" } }).catch(() => undefined);
  };

  if (problem) {
    return (
      <Card title="Send a report to the developers">
        <ErrorState title="The report could not be made" action={
            <Button
              onClick={() => {
                setProblem(null);
                setTries((count) => count + 1);
              }}
            >
              Try again
            </Button>
          }>
          {problem}
        </ErrorState>
      </Card>
    );
  }
  if (!report) {
    return (
      <Card title="Send a report to the developers" aria-busy="true">
        <LoadingState label="Making the report" />
      </Card>
    );
  }

  const link = githubReportUrl(report, comment);
  const download = () => {
    const file = reportFile(report, comment);
    const url = URL.createObjectURL(new Blob([file.text], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    noted();
    setDone(`Saved as ${file.name} in this computer's downloads. To send it, open the report form on GitHub and drag the file in.`);
  };

  return (
    <Card
      title="Send a report to the developers"
      description={`Optional. It helps the people who make ${APP_SHORT_NAME} see how it runs at real events. Nothing leaves this computer unless you send it.`}
      data-event-report
    >
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-1 text-base">
          <li>
            <span className="font-semibold">In it:</span> the version, the server&apos;s size and speed, how many screens, divisions, people and matches, how long
            things took, and how often things were undone or went wrong.
          </li>
          <li>
            <span className="font-semibold">Never in it:</span> names of people, clubs or the event, anyone&apos;s scores, passwords, the event code, network
            addresses or the date.
          </li>
        </ul>

        <Disclosure title="Read the whole report first" data-report-full>
          <div className="flex max-h-[28rem] flex-col gap-4 overflow-y-auto pr-1 text-white" tabIndex={0} aria-label="The whole report">
            {reportSections(report).map((section) => (
              <section key={section.title}>
                <h3 className="font-semibold">{section.title}</h3>
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-soft">
                  {section.lines.map((line) => (
                    <li key={line} className="break-words">
                      {line}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Disclosure>

        <div>
          <label className="label mb-1" htmlFor="report-comments">
            Your comments (optional)
          </label>
          <textarea
            id="report-comments"
            className="field min-h-28"
            maxLength={COMMENT_MAX}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="What went well, what was hard, what you wished it did."
          />
          <p className="hint mt-1">Please do not type anyone&apos;s name: the report goes on a public page on GitHub.</p>
          {names.length > 0 && (
            <p className="notice notice-warn mt-2" role="status" data-report-names>
              Your comments mention {names.join(", ")}. Take names out before you send it.
            </p>
          )}
        </div>

        {!link.full && (
          <p className="notice notice-info">
            This report is too long to fill in on GitHub whole, so the form gets a short summary. Download the file as well and drag it into the form.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon="download" onClick={download}>
            Download the report
          </Button>
          <ButtonLink
            icon="external"
            href={link.url}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              noted();
              setDone("The report form opened in a new tab. Read it there, then press Create to send it.");
            }}
          >
            Open the report form on GitHub
          </ButtonLink>
        </div>
        <p className="hint">
          The GitHub form needs the internet and a free GitHub account. No internet at the venue? Download the report now and send it from home.
        </p>
        {done && (
          <p className="notice notice-good" role="status">
            {done}
          </p>
        )}
      </div>
    </Card>
  );
}
