# EduMate release plan

Start with a single Moroccan tutoring centre. Validate language and vocational training rules separately before commercial rollout. Keep the seeded demo and the clean pilot in different databases. Each phase ends with a reproducible test and a staff walkthrough. Phases 1–4 are implemented in the local pilot. Automated tests pass for the core workflows. Staff walkthroughs and on-site acceptance remain pending. Phase 5 is in progress. Browser attendance retries, passphrase-protected offline reopening, conflict review, staff password reset, one-time director recovery, session revocation, optional HTTPS and director summaries are implemented. Physical acceptance on two phones and deployment remain pending. Phase 3 covers monthly fixed packages and individual partial receipts. Directors can reverse ordinary expenses with a reason on the original day before closing. Salary corrections and formal accounting review remain open.

The [centre operations](README.md#centre-operations) workflow connects phases 2–4. Directors can create teachers with hourly pay, check rooms for an interval, book a class, schedule a monthly price change and export a class-level operating comparison. Reception can check rooms. During staff acceptance verify physical room capacities, confirm teacher hours including cover, reconcile a price change and check the treatment of shared fixed salaries.

Phase 6 is underway. The pilot now creates verified encrypted backups after setup, on startup, hourly after changes and at cash close. A director can also request a copy. Automated tests cover restoration to a separate database, damaged archives, missing keys and refusal to overwrite live data. Arabic RTL is available for sign-in, the dashboard, enrolment, schedule browsing, payment entry and teacher attendance including offline access. Finish Arabic for administration, finance, teaching, payroll, documents and validation messages. Review both languages with staff. A clean Windows PC recovery drill, off-device storage procedures, accessibility review, packaging and centre acceptance remain pending. See the [recovery drill](README.md#protected-backups-and-recovery-drill).

Phase 7 has started with [prepaid session and hour packs](README.md#prepaid-session-and-hour-packs). The desk can sell at enrolment, renew, check low balances and reconcile each sale with receipts and class income. Hour packs reconcile scheduled and confirmed minutes. Printable bilingual statements list purchases and deductions. Still to validate with staff are overuse, expirations, refunds and transfers at term end.

Phases 8 and 9 are implemented for the local pilot. [Reception and admissions](README.md#reception-and-admissions) includes printable QR cards, check-in pending roll confirmation, payment shortcuts, an 80 mm print layout, lead history, trial and placement appointments, waiting lists, follow-up reminders and source conversion counts. Verify a physical USB QR reader and printer, test peak arrivals with staff and review prospect retention before rollout.

Phase 10 [reviewed messages](README.md#reviewed-messages) is available in the local pilot. Office staff can review French, Arabic and Darija reminders, manage contact preferences and record manual sends. Tests simulate the WhatsApp handoff. Check it on actual centre devices with a consenting test recipient and review wording and privacy before rollout.

Phase 11 [centre profiles](README.md#centre-profiles) is available in the local pilot. Mixed classes, placement history, next-level suggestions, hourly offers and numbered attendance attestations are implemented. Validate actual progression rules, cycle dates, correction procedures and printed documents with each centre type.

Phase 12 [monthly accounting](README.md#monthly-accounting) is available for the director in the local pilot. Check the transaction journal, summary CSV, payroll adjustment and manual bank totals against a real workflow using fictional data before rollout.

Phase 13 [suppliers and stock](README.md#suppliers-and-stock) is available in the local pilot. Check physical stock, partial settlements and sale reversals with reception and accounting staff. Supplier returns and inventory valuation remain open.

Phase 14 [weekly resource planning](README.md#weekly-resource-planning) is available in the local pilot. Test cover changes on two phones, check room counts against the centre roster and print one busy week on the centre printer.

Phase 15 [mobile pairing](README.md#pair-a-phone) supports one-time HTTPS invitations, account approval and session revocation. The optional Tailscale launcher is tested with simulated CLI output. Real mobile data, private DNS, certificate renewal and two physical devices still need a centre trial.

Phase 16 [business documents](README.md#business-documents) supports centre identity versions, numbered invoices, registration agreements and a bilingual document register. Check taxes, timing, registration terms and correction procedures with a Moroccan accountant and legal adviser. Physical print acceptance is pending.

Phase 17 is deferred. Phase 18 [branches](README.md#branches) is implemented for a shared-server pilot. Directors can switch sites, compare monthly totals, export CSV and transfer students. Test with staff at two physical sites, validate the transfer-month policy and review per-site document numbering and backup recovery before commercial rollout.

Phase 19 [quick search and daily shortcuts](README.md#quick-search-and-daily-shortcuts) is implemented in the local pilot. Time the new workflows with reception and teachers on their own devices before release.

Phase 20 [student and parent portal](README.md#student-and-parent-portal) is available in the local pilot. Verify recipient identity procedures, financial visibility, device revocation and physical phone connectivity before rollout.

Phase 21 [daily operations and reminders](README.md#daily-operations-and-reminders) is implemented in the local pilot. Check timing, contact consent and the daily report with staff. WhatsApp delivery remains manual.

Phase 22 [guided demo and centre branding](README.md#guided-demo-and-centre-branding) is available locally. The [5,000-student test](README.md#large-centre-benchmark) uses one browser. Test on centre hardware under concurrent load and finish the remaining Arabic copy review before paid release.

Phase 23 [academic years and report cards](README.md#academic-years-and-report-cards) is available locally. Confirm the two-semester structure, grade weighting, report format and reviewed class transitions with pilot centres.

Phase 24 [campaign reporting and reviewed follow-ups](README.md#campaigns-and-prospect-follow-up) extends admissions. Verify with reception staff using fictional records before enabling any real outreach.

Phase 25 [scheduling changes and trial reservations](README.md#scheduling-changes-and-trial-reservations) is available locally. Validate the preview, trial capacity and makeup workflow with a centre director.

Phase 26 [teacher portal](README.md#teacher-portal) is available locally. Pilot the teacher and family views on phones at the centre.

Phase 27 [family payments](README.md#family-payments) is available locally. Validate guardian verification, shared phone consent, receipt reprints and partial payments with reception.

Phase 28 [recurring billing and advances](README.md#recurring-billing-and-advances) is available locally. Check billing dates, commission treatment and receipt reconciliation with a centre.

Phase 29 [monthly progress and attendance](README.md#monthly-progress-and-attendance) is available locally. Review follow-up criteria and sample bilingual reports with staff before using them in a centre.

| Phase | Scope | Exit test |
|---|---|---|
| 1 · Local pilot | Initial director, staff permissions, daily groups, enrolment, attendance, current-month receipts, reversal, activity and snapshot | Create a centre from zero. Verify teacher visibility, payment cancellation and recovery in a new database. |
| 2 · Enrolment and scheduling | Student and guardian records, editable contact details, duplicate review, groups per subject, term dates, capacity, recurring lessons with durations, holidays, transfers, archive, import preview | Enrol a student in three groups. Reject overlapping room, teacher and student bookings. Move one lesson without rewriting past attendance. |
| 3 · Finance | Dated tuition obligations per enrolment, packages, discounts, pauses, opening debt, payment methods and allocations, historical balances, expenses and cash close | Reconcile two months across partial payments, cancellations and transfers. Match signed daily totals and receipt exports exactly. |
| 4 · Teaching and payroll | Taught hours, cover, assessments, absence follow-up, payment agreements, advances, statements and approved period locks | Compare fixed, hourly and collected-fee compensation with an independent worked example including a reversal. |
| 5 · Connected mobile | Account lifecycle, reset and recovery, encrypted transport, centre isolation, scoped data, device revocation, offline attendance queue, conflict review and owner summaries | On two physical phones and the desktop, interrupt networking, retry without duplicate writes, reject stale edits and isolate different centres. |
| 6 · Distribution and acceptance | Arabic RTL, French, keyboard and accessibility review, verified document templates, export and deletion procedures, privacy and security review, scheduled protected backups, Windows installer, signed updates, rollback and support terms | Restore on a clean PC, upgrade an existing centre safely, validate with staff at two centres, reconcile a full billing cycle and close critical defects before a paid release. |
| 7 · Flexible billing | Session and hour packs, instalments, registration fees, family pricing and credit notes | Reconcile mixed subscriptions across two months, offline retries, refunds and cash close. |
| 8 · Reception | Student cards, QR and USB scanner check-in, quick collection and thermal receipts | Scan, identify and collect without requiring a phone or internet. |
| 9 · Admissions | Prospects, trials, waiting lists, follow-ups and source reports | Convert an enquiry once, including simultaneous submissions. |
| 10 · Communication | Reviewed balance, absence, renewal and schedule messages | Verify recipients and privacy settings before sending. |
| 11 · Centre profiles | Tutoring, language cycles and professional training | Validate calendars, progression and document templates separately for each type. |
| 12 · Accounting | Monthly reports, accountant exports and reconciliation | Reconcile a full month with a centre director and accountant. |
| 13 · Suppliers and stock | Receiving, balances, inventory and student sales | Reconcile stock counts, invoices and cash movements. |
| 14 · Resource planning | Staff and room planning | Verify availability and scheduling conflicts. |
| 15 · Mobile access | HTTPS QR pairing and private network launcher | Verify teacher attendance, director access and revocation from two phones on separate networks. |
| 16 · Business documents | Receipts, invoices, registration and training documents | Review samples, numbering and credit notes with local professionals. |
| 17 · Distribution | Windows licensing and installer | Complete phase 5 and 6 acceptance checks before paid release. |
| 18 · Branches | Separate sites, permissions and consolidated reporting | Verify site isolation and transfers. |
| 19 · Productivity | Role-specific search, keyboard navigation, guided setup, quick enrolment, receipts and attendance | Compare staff timings and verify correct student and site selection. |
| 20 · Student and parent portal | Single-student access, schedule, attendance, marks, balances, receipt summaries and announcements | Check family isolation, actual phone access, corrected receipts and revocation. |
| 21 · Daily operations | Site reminder rules, advance and repeat notices, upcoming classes, pack deadlines, family alerts and director summary | Check changed facts, opt-outs, renewal reversals and daily totals. |
| 22 · Commercial readiness | Role tours, guided setup, branding, French and Arabic workflows, paged lists and conditional refreshes | Run a staff demonstration, verify identity across screens and test multi-user load. |
| 23 · Academic management | Academic years, two semesters, scheduled exams, weighted marks, printable reports and reviewed batch re-enrolment | Verify historical marks, semester boundaries, family access, fees and batch rollback. |
| 24 · Admissions follow-up | Campaign conversion and collection totals, closure reasons, reviewed WhatsApp drafts and next actions | Check consent changes, duplicate sends, cohort cutoffs and cancelled payments. |
| 25 · Advanced scheduling | Weekly series edits, conflict suggestions, protected trial seats and makeup tracking | Verify conflicts on later weeks, closed dates, cancellations, trial conversion and family visibility. |
| 26 · Teacher portal | Lesson journal, homework tracking, leave approvals and personal payment history | Verify draft privacy, family visibility, teacher scope and timetable conflicts. |
| 27 · Family payments | Sibling links, discounts, split payments, family receipts, parent access and WhatsApp drafts | Check all-or-nothing posting, cancellation totals, consent changes and revoked access. |
| 28 · Recurring billing | Subscription cycles, recurring sibling discounts, registration and insurance, instalments, overdue amounts and advances | Verify rollovers, payment splits, cash closure, credit use, invoices and reversals. |
| 29 · Academic progress | Monthly comparisons, absence follow-up, teacher activity and family reports | Verify grade weights, missing data, substitute attribution, scoped records and private notes. |

Before collecting real records, review applicable Moroccan privacy, accounting and document requirements with qualified local support. During pilots use fictional records. Measure registration time, payment time, attendance time and operator errors against the centre's existing workflow. Aim for 45 seconds, 10 seconds and 15 seconds respectively with no lost records.
