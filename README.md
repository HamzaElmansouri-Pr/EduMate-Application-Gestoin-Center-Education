# EduMate · Local pilot

French-first ERP pilot with Arabic support and separate branches on a shared installation. Use fictional records only. [Delivery phases and acceptance tests](ROADMAP.md).

Use Node 22.13+ and npm from this directory. Install once with `npm ci`.

| Command | Address | Purpose |
|---|---|---|
| `npm start` | http://127.0.0.1:4173 | Demo with open profile switcher and synthetic records in demo.sqlite |
| `npm run pilot` | http://127.0.0.1:4174 | Separate empty centre with individual accounts in pilot.sqlite |
| `npm run pilot:mobile` | Private HTTPS address printed at startup | Optional Tailscale launcher for the configured pilot |
| `npm test` | Temporary local ports | Chromium and API tests using disposable databases. The loopback HTTPS test needs the OpenSSL CLI. Install Chromium once with `npx playwright install chromium` if missing. |
| `npm run benchmark` | Temporary local port | Measures a fictional site with 5,000 students and 200 classes in Chromium. |

## French and Arabic

Choose **العربية** in the top bar or on the sign-in page. **Français** switches back. Each browser remembers the choice separately for each site, including when reopening offline. Switching languages keeps the current page and draft inputs. The Arabic view uses right-to-left navigation and Moroccan dates with Western digits.

Try registering a fictional student under **تلميذ جديد**, then record a payment under **تسجيل أداء**. As a teacher, open **الجدول** and select today's class. Choose **الجميع حاضر**, adjust individual marks and select **تأكيد الحضور**. The same attendance reopens in French. The Arabic buttons ح, غ and م correspond to present, absent and late.

Arabic covers sign-in, the dashboard, student list and enrolment, schedule browsing, payment entry, attendance and teacher offline access. Some validation messages, administration, teaching and payroll, financial reporting, receipts and exports still use French. Review terminology and layouts with staff before deployment.

## Guided demo and centre branding

Open the demo dashboard and choose **Visite guidée**. Use **Suivant** and **Précédent** to move between working screens. Exit at any time with the close button. The tour itself does not submit forms. Changes made through normal controls persist in the demo database. Use fictional records. Select another demo profile from the header to start that role’s tour.

| Profile | Demonstration | Desktop shortcuts |
|---|---|---|
| Direction | Reception, schedule, overdue balances, message queue and setup | Cash, teacher pay and documents |
| Secrétariat | Reception, admissions, overdue balances and messages | Check-in, prospects and overdue payments |
| Professeur | Schedule, assessments and teaching hours | Schedule, grades and absences |

On phones, tap the search icon to find the same role-specific shortcuts. In a new pilot site the dashboard recommends the next setup step and shows progress from teacher creation through first enrolment. **Profil du centre** and **Logo et identité** are optional.

Under **Centre → Logo et identité**, the director can save the legal name, address and optional PNG or JPEG logo. This uses the same identity as new documents. Earlier documents retain their previous identity. Staff and family views display the current name and logo. Only those two branding fields are shared with teachers and the family portal.

## Large centre benchmark

Use Node 22 and Playwright Chromium. Run `npm run benchmark` outside a test run because the command rebuilds the application. The script creates a temporary SQLite database with 5,000 students across 200 groups and verifies lookup of a student outside the first 60 records. It removes the test database on exit. The benchmark uses one local browser and a single month of tuition. It does not measure simultaneous branches or internet latency.

| Measurement | Initial run | Median of three runs after changes |
|---|---:|---:|
| Open student list | 1,859 ms | 125 ms |
| Find student by exact ID | 518 ms | 36 ms |
| Unchanged refresh response body | 3,738,832 bytes | 0 bytes |
| Rows rendered initially | 5,000 | 60 |

Timings vary with hardware and load. Search and totals cover the full list. Unchanged periodic reads use authenticated conditional requests. The initial snapshot and refreshes after changes still transfer the full dataset, about 3.74 MB in this fixture.

## Walkthrough

1. Start the pilot on a trusted PC. The first local visitor creates the only director. Save the password securely. Generate a recovery code in **Compte et appareils** before losing access.
2. Under **Centre**, add a professor with an hourly rate, register a room and create a class. Use **Collaborateur** for secretarial access. At least one weekday must occur in the term.
3. In a fresh tab sign in as secretary. Enrol one fictional student, collect a partial payment and click the receipt under **Paiements** to print.
4. Sign in as professor in a separate browser profile. Open the class, set everyone present, mark exceptions and confirm. The dashboard polls every four seconds. Drafts stay in this browser until submitted or cleared. Internet is unnecessary, but the local server must run.
5. The director can review the last 50 recorded operations under **Centre**, suspend accounts or open a receipt and cancel with a reason. A cancellation keeps the original record and restores the balance.

Sessions end at logout, suspension, server restart or after eight hours. Each tab holds its token in session storage. Only the demo supports profile switching. Do not expose these local ports publicly.

## Branches

One installation hosts all sites in the same SQLite database. The original centre stays the primary site. A director can work across sites. Staff logins are unique across the installation and each teacher or receptionist belongs to the site where their account was created. Use separate accounts for staff working at two sites. The demo role switcher returns to the primary site. Check real permissions in the configured pilot.

1. On the dashboard open **Sites et bilan → Nouveau site**. Enter a unique site name, choose **Créer le site**, then **Ouvrir**. Use **Site actif** to switch. Finish any edits before switching. Create staff, rooms, classes and document details independently at each site. Sites have their own registers, finances, attendance, stock and numbering. Review numbering across branches with the centre accountant before using real documents.
2. Under **Sites et bilan**, choose a month and **Comparer les sites**. The report and CSV combine dated collections and paid expenses, excluding cancellations and undated legacy receipts. Net flow is receipts less payments. Outstanding tuition is the current unpaid amount for the selected billing month. Enrolment counts reflect active records today. The report also lists the latest 100 transfers.
3. To transfer an active student, open **Élèves**, select the dossier and choose **Transférer vers un site → Voir les classes disponibles**. Select one destination class. Check-in or attendance today and unused or unresolved packs can prevent a transfer. Resolve those records first. Confirm only after reviewing the destination and tariff.
4. The transfer archives the source enrolment and creates the destination record together. It carries the name, guardian and phone. The source keeps its payments, debts, attendance and documents. The destination issues a new card, starts with messaging disabled and pauses monthly tuition for the transfer month. Review the destination fee for the next month. Additional classes can be selected in the new dossier. There is no automatic transfer reversal.
5. Backups and restore operations cover every site together. The branch feature requires a shared running server. Separate PCs with independent databases do not synchronize. Use fictional records for the pilot.

## Reception and admissions

Directors and secretaries have two dashboard shortcuts. The same tools are under **Élèves → Réception** and **Élèves → Prospects**. These operations require the centre server. They work on the local network without external internet access.

**Reception**

1. Search by student or guardian name, phone or the printed number (including the #). Open **Carte élève → Imprimer la carte**. Each active student has a unique card. The printed face includes their name and number. The QR contains only a replaceable lookup code. It is not a login credential. Use **Carte perdue ?** to replace a lost card.
2. Focus the scan field and use a 2D QR reader configured as a USB keyboard with Enter as the suffix. Confirm the name and select **Pointer** for the appropriate class. A second scan does not automatically change attendance. Select **Annuler l’entrée** to undo before final attendance.
3. Reopen today's roll online to see arrivals marked present. A draft or previously confirmed mark takes priority. The teacher reviews the whole list and confirms. Only the confirmed roll consumes credits. An already downloaded offline roster does not receive later arrivals.
4. Select **Encaisser** to collect against a monthly bill or open the pack balance to renew. The receipt opens after collection. For **Ticket 80 mm**, select the printer’s 80 mm paper profile and disable browser headers and footers. The printable content is 72 mm wide. Verify scaling with the actual printer.

**Prospects**

Record the contact, course interest, referral source, stage and next follow-up. Review **À relancer** and **Rendez-vous du jour**. A trial linked to a class must match its scheduled time. Tests and unreserved trials are internal reminders. Select **Réserver une place pour cet essai** to hold a seat. No message is sent automatically. **Liste d’attente** shows current free seats. Select **Inscrire** to review the prefilled details. Enrolment, optional pack collection and conversion commit together. The conversion report counts enrolled prospects by source. **Payé** means the enrolled student has at least one non-cancelled payment, including partial payments. Teachers cannot access the prospect list or card codes.

## Campaigns and prospect follow-up

Under **Élèves → Prospects**, enter a campaign name alongside the referral source. Reuse the suggested name for later enquiries. Search also matches campaigns. Choose **Sans suite** to close a prospect with a reason and clear their follow-up. Reopening the prospect removes the current loss reason from reports and keeps the earlier closure in history.

**Campagnes et motifs de clôture** groups all prospects for this site by source and campaign, independently of the list search and status filter. The month selects the first enquiry. Enrolments, current losses and collections are cumulative for those prospects, including later payments. Cancelled payments and shop sales are excluded. Amounts reflect collections, not profit or advertising ROI.

WhatsApp is optional and disabled for existing prospects. After obtaining permission for the saved Moroccan mobile number, record consent in the form. Changing the number clears the checkbox. Review the French or Arabic draft before opening WhatsApp. Opening shares the number and text with WhatsApp via a URL that may remain in browser history. Send manually. Return to confirm only after sending and optionally set a future follow-up. Leaving the date blank ends the reminder. The history records a staff declaration, not delivery. One confirmation per prospect per day is allowed. Consent for enrolled students is managed independently.

## Reviewed messages

Open **Messages** on the dashboard or **Élèves → Messages** with a director or office account. Teachers cannot open the queue. The default view includes due balances, absences awaiting follow-up, packs with at most two lessons left (including hourly equivalents), timetable changes and closures. A move to another day creates separate notices for the original and replacement dates. Use a category filter to revisit a notice or review upcoming balances.

1. In **Contacts**, check the student record, guardian and Moroccan mobile number (06, 07 or international +212 format). WhatsApp starts disabled. Record agreement only after checking with the recipient and choose French, Arabic or Darija. Return here to disable contact. Changing the student name, guardian or phone clears the approval.
2. Open a reminder, edit the draft and verify the recipient and text. EduMate checks the current record before copying or opening WhatsApp. Refresh and review again if another operator changes the balance, schedule or contact.
3. **Ouvrir WhatsApp** needs internet and shares the phone number and draft with WhatsApp in a URL. Links can appear in browser history. Check the conversation and press send yourself. Copying places the draft on the device clipboard. Keep shared devices private.
4. Confirm only after sending. **Historique** shows the latest 200 staff declarations, without storing draft text or verifying delivery. Confirming removes the unchanged reminder from the pending list and blocks a repeat confirmation that day. Record the outcome of an absence separately.

Use fictional data during training. Before using real contacts, review access, permissions, retention and external sharing with the centre.

## Centre profiles

As director, open **Centre → Profil du centre**. The initial default is **Soutien scolaire**. Each new class can override it. Existing classes keep their timetable, enrolments and prices. Use **Centre → Classes → Définir le parcours** to classify an existing class. Review the choice before recording results, which lock the class profile.

| Type | Class setup | Student workflow |
|---|---|---|
| Soutien scolaire | Subject and school level with optional suggestions | Monthly fee and attestation de suivi |
| Centre de langues | Language, group, cycle and A1–C2 target | Record placement, validate participation, see the next level and matching groups with seats |
| Formation professionnelle | Module, group and programme with an optional hourly offer | Select the pack explicitly at enrolment to replace monthly billing for that class. Otherwise monthly fees apply. |

For a walkthrough, classify the demo Anglais group as a language cycle with target B1. In **Élèves**, open an enrolled student's dossier and choose **Parcours et attestations** before editing other fields. Office staff can record the test result. Prospect appointments remain separate. The next level is a suggestion based on the class target. Staff review actual eligibility, schedule and enrolment separately.

After the course begins, only the director can confirm participation and issue a numbered attestation. Check the name and class first. This step is final and relies on staff verification. It does not check attendance totals, certify proficiency, change billing or transfer the student. Reopen the dossier to print the same record in French or Arabic. Review templates, signatures and correction procedures with each centre before live use.

## Centre operations

- **Professeurs → + Professeur** creates the profile and a current-month hourly agreement together. The pilot also requires a login and password. The open demo creates fictional profiles without sign-in. Click the rate to review or change the agreement. Existing staff without a rate show **Définir le tarif**. Confirm actual teaching minutes in **Suivi**. A 90-minute lesson at 120 DH/hour earns 180 DH for the person who taught it. Monthly earnings are rounded to whole DH. The director can still choose a fixed or percentage agreement.
- **Salles** shows room availability for a selected Casablanca date, start and duration. Adjacent lessons can use the same room. Bookings reflect timetable exceptions and centre closures. Reception has a read-only view. **Réserver** opens a new class with that room and a one-day term. To repeat it extend or clear the end date and choose weekdays. Check the class fee even for a single session.
- On upgrade, each distinct timetable room becomes a room record. The initial capacity is the largest class limit associated with that room. Verify those limits against physical seating before accepting enrolments. **Modifier** changes capacity or puts a room out of service. Existing lessons stay scheduled and flagged until moved or cancelled in **Planning**. Capacity cannot be reduced below an assigned current or future class limit.
- **Classes → + Classe** assigns a professor, room, capacity, weekly schedule and monthly price per student. The initial room can be created with the first class. Use **Salles** to add more. Click an existing class price to schedule a change for the next calendar month. The new fee continues in later months. Existing bills retain their values. Individual packages and discounts still apply.
- **Bilan** is a director-only monthly comparison and CSV export. It uses receipts attributed to classes in their collection month and teacher earnings in their teaching month. Cancelled receipts and receipts without dates are excluded. Fixed salaries are allocated in proportion to confirmed minutes, hourly pay by minutes and commission by assigned receipts. A fixed salary without minutes stays unassigned. Missing agreements on activity and pending lesson confirmations suppress the affected class difference. This operating comparison excludes overhead, taxes and undated legacy collections. It cannot establish net profit.

## Prepaid session and hour packs

1. In **Centre → Classes → Ajouter un pack**, choose **Séances** or **Heures**. The director sets the quantity (1–500 whole sessions or hours) and total price in DH. One current offer per class. Updating its price or quantity affects future sales only. Existing packs retain session units on upgrade. The unit stays locked while a class has active pack accounts.
2. In **Nouvel élève**, select the classes, then **Pack à l’inscription**. The default is monthly billing. **Inscrire et encaisser** registers the student, collects the pack in full and opens the receipt. The operation rolls back together if validation fails.
3. For a current student, choose **Élèves → Pack**. The first purchase replaces the selected class's monthly fee starting this month and continuing across calendar months. Other classes still accrue monthly. First conversion requires a standard bill without monthly payments and no present or late attendance on earlier days of this month. A present or late mark from today counts immediately. A pack is separate from a fixed monthly **Forfait**.
4. For session packs, present and late each use one session. For hour packs, both reserve the scheduled duration until the director confirms actual minutes under **Suivi → Séances**. A four-hour pack shows 2 h 30 min after attendance for a 90-minute class and 2 h 45 min if the director confirms 75 minutes. Late arrival uses the full confirmed class duration. Absences use no credit. Attendance corrections replace that day's usage. Replaying the same offline submission does not deduct credits twice. Attendance remains available without credit. A negative balance represents extra sessions already attended, deducted from the next purchase.
5. **Packs à renouveler** filters students with at most two scheduled lessons of credit. Select a student’s balance, then **Relevé du pack** to print purchases, cancellations, deductions and remaining credit in French or Arabic. Provisional minutes are labelled. Packs have no automatic charge or expiry. Teachers receive no pack balances.
6. Pack receipts count in cash closing, class collections and commissions. A director can void a receipt on the day of collection before close if enough unused credits remain. Voiding the only unused purchase restores normal monthly billing. Removing a class or archiving a student requires its pack balance to be zero and all hourly deductions to be confirmed. Check remaining class dates before selling. There is no automatic refund, credit transfer or end-of-term settlement yet.

## Protected backups and recovery drill

After setup the pilot creates an encrypted archive at startup, checks hourly for changes while running and starts another backup when the director closes the cash drawer. Open **Centre → Sauvegarder maintenant → Créer une copie** for an extra backup. Check the latest filename and status under **Récupération et stockage**. The demo and recovered copy skip automation.

- Copy the encrypted files from `backups/protected/` to a different device. Keep a separate secure copy of `.edumate/backup.key` as soon as the first backup completes. Losing the key makes those archives unusable. The director recovery code cannot decrypt them.
- To change paths set `EDUMATE_BACKUP_DIR` and `EDUMATE_BACKUP_KEY` before starting the pilot. Preserve the existing key. Files stay local by default. Monitor free space and manage retention manually. The working database, temporary snapshots and restored databases are plaintext.
- If backup fails, check disk space, permissions, the original key and the most recent archive. A missing key or unreadable latest archive blocks new backups. Preserve all copies and verify recovery from a known good archive before moving a damaged file out of the backup folder. Retry from **Centre** and confirm a new filename.

On an isolated computer with the same EduMate version, run `npm ci` and `npm run build`. Supply the actual archive and key paths to `npm run restore -- backups/protected/FILENAME.edu .edumate/backup.key`. The command checks authentication, SQLite integrity, foreign keys and centre tables. It prints record counts and creates a separate `recovered.sqlite`. It refuses to overwrite an existing file.

Run `npm run recovered` and sign in at http://127.0.0.1:4175 with credentials valid at backup time. Compare attendance, payments, cash close and professor statements. This copy is writable. It never replaces the pilot automatically. Issue a fresh director recovery code if returning a restored database to service.

The legacy `npm run backup` command still produces an **unencrypted** SQLite snapshot. Use `npm run backup -- backups/FILENAME.sqlite` only for trusted plaintext snapshots.

## Enrolment and scheduling

- **Élèves** opens a searchable list. Select the student's name to update contact details, change groups or archive and restore the record. Filter by student name, guardian, phone or #number. Similar names and shared phone numbers require review.
- **Importer** accepts up to 100 pasted tab-separated or semicolon-separated rows. Use four fields without a header, for example `Aya Test;Parent Test;0600000000;1,2`. The group key is under **Numéros des groupes**. Preview the names and subjects first. The server checks duplicates, capacity and scheduling on submission. One failure rolls back the batch. Quoted separators and binary spreadsheets are unsupported.
- **Planning** shows today and upcoming dates. The director can close or reopen a date and move or cancel an individual session. A group has at most one session per day. Attendance can only be recorded today. A submitted attendance record blocks moving its lesson, closing its day and removing a marked student from that group for the rest of the day.
- First startup migrates existing one-group records automatically. Existing classes receive daily 60-minute slots and at least 30 seats. The migration preserves prior attendance and payments. Inspect legacy schedules for overlaps before adding students.

## Finance

Open **Paiements** to change the report month or export receipts, expenses and signed drawer totals as CSV. A movement belongs to the month it was collected or spent. A student balance belongs to the month tuition was billed. Payments are in whole DH.

- **Échéances** shows tuition by student and period. Filter all open periods, copy a French payment reminder or record a partial payment against one period. The oldest unpaid period is selected first. Nothing is sent automatically.
- **Tarif** is available to the director. The current month's tuition is the sum of active group fees, with full charges for any month intersecting the term. Default due date is the 10th or enrolment date if later. A discount subtracts a fixed amount. A package replaces tuition with a fixed monthly price. A pause waives that month's tuition only. Opening debt can be added in the first ledger month. Each adjustment requires a reason.
- A transfer revises only the current month's tuition. The server rejects changes that would take the new total below collected amounts. Archiving freezes the current bill and stops future charges. A new month starts on the first office or director request, including skipped months. Staff must check the computer clock.
- **Versements** and **Dépenses** accept cash, card, transfer and cheque. A director can cancel a new receipt with a reason on its original day before close. To correct an ordinary expense on the same day before close, the director selects **Dépenses → Annuler**, records a reason and enters the replacement separately if needed. The original remains in history and its CSV movement becomes zero. Salary-linked expenses are excluded.
- **Caisse** uses opening float + cash receipts − cash expenses. The director counts physical cash and explains discrepancies before confirming. Final closure blocks all new movements and cancellations on that Casablanca date. It cannot be reopened from the UI. The next day starts with an independent opening float. The director's account identifies the person closing. CSV exports are not digitally signed.
- Pre-upgrade receipts retain their recorded month. Unknown methods and dates are not guessed or counted as daily cash. The ledger begins in the upgrade month. Review prior balances manually before using opening debt. There is no automatic reconstruction of pre-upgrade bills.

## Recurring billing and advances

Open **Paiements → Échéances**, find a student and expand **Facturation et avances**. All amounts use whole DH. Check the centre computer's date before opening the app. EduMate creates bills when the server is accessed, including any skipped months. No bank debit or automatic message is sent.

- **Abonnement et frais** is for directors. Configure an unpaid current bill before setting an instalment schedule. Keep class pricing or enter a fixed total for the student's monthly, quarterly or annual cycle. Choose an inclusive end month that covers whole cycles. The cycle price is billed at the start of each cycle when the student has active monthly tuition. Intervening months have no new tuition charge. **Arrêter le renouvellement** preserves the current cycle. Regular class pricing resumes after the final cycle.
- **Inscription** and **Assurance** apply once on the current bill. They are excluded from the basis for teacher commission. The **Remise fratrie par cycle** field is available for linked students. It applies a fixed DH discount per billed cycle while the same verified family link remains valid. After relinking, review the rule at renewal.
- **Échéancier** accepts up to 24 increasing dates. Start by reducing the first amount, then add a date for the balance. The full schedule must equal the bill total including any payments already received. Payments cover the oldest portion first. This schedule belongs to one bill. Future cycles use the standard due date unless a director sets a new schedule.
- **En retard uniquement** shows overdue amounts across all periods, excluding future instalments. Individual reminders use the amount due or the next scheduled instalment. The family portal shows each open portion and its due date.
- **Avance** records a receipt immediately. Select **Utiliser le crédit** on a bill to apply all or part of a student’s eligible advance. Credit stays with this student at this site. It is carried forward until applied manually. Class and teacher allocations reflect the application date. The original receipt is the only cash movement. The class report shows the change in unapplied credit separately.
- A director can reverse an application on its original day before closing the cash drawer. An advance cannot be cancelled while allocations remain active. For a settled bill paid with credit, open its invoice from **Échéances**. Only the amount applied to that bill appears on its invoice. A reversed allocation flags an issued invoice for review.

## Weekly resource planning

As director, open **Planning** and select a date. **Disponibilités** checks a time and duration against current lessons, exceptional moves, one-day substitutes, closures and staff availability. Teachers are assumed available unless disabled, booked or blocked. Available rooms show capacity. A lookup does not reserve a slot.

1. Select **Remplacer** for an upcoming lesson before attendance. Choose a free teacher. A one-off replacement follows the lesson if moved and is removed on cancellation. To restore the original teacher, remove any conflicting leave first and select that teacher again.
2. Under **+ Indisponibilité**, record full-day leave or a time range, including an inclusive end date and the weekdays it applies to. If a lesson conflicts, reassign, move or cancel it first. **Indisponibilités → Retirer** removes a whole block. Teachers can also submit requests under **Suivi → Demandes**. Directors decide them.
3. On the covered date the substitute can take attendance. Temporary access does not grant grading privileges or student contact information. Refresh mobile devices after reassignments. A stale roll can be rejected when it reconnects. Confirm the actual teacher and minutes under **Séances** before payroll. Receipt-based commissions stay with the normal teacher assignment.
4. **Planning hebdomadaire** shows Monday through Sunday for the selected week. Filter by teacher or room, then print or save as PDF. Totals use scheduled hours. Seat occupancy uses current enrolment divided by room capacity, weighted by scheduled minutes. It does not measure actual attendance or the fraction of centre opening hours booked.

## Scheduling changes and trial reservations

As director, open **Planning → Modifier**. Keep a single date or choose **Répéter chaque semaine** for a window of 2–12 weeks. The preview lists the actual dates. A recurring change sets the time and room for that weekday within the class term. It leaves the base timetable intact. Later closures, one-off changes, substitutes and scheduled exams are skipped. At least two sessions must remain. Any conflict on a listed date rolls back the entire series.

**Créneaux disponibles** offers nearby times and rooms using teacher leave, covers, shared students, room capacity and other bookings. It checks the time you entered plus half-hour starts from 08:00 to 22:00. Staff choose and save a suggestion. The server checks the whole schedule again. These suggestions are not holds or an opening-hours policy.

Cancelling an individual session adds it to **Séances à rattraper**. Open **Planifier un rattrapage** and choose a free date in the same class term. The editor can suggest dates in the following 28 days. The replacement uses the normal teacher and duration. Staff can assign cover afterwards. There is one session per class per day. A daily class needs an available date, including the original date if still available. Moving a makeup keeps it linked to the cancellation. Cancelling it returns it to the queue. The family agenda identifies makeups within its 14-day window. Whole-centre closures and historical cancellations do not create makeup items.

Under **Élèves → Prospects**, choose **Séance d’essai** and a class. Select a suggested session to hold a seat or enter the exact appointment and tick the reservation option. The hold takes effect when saved. Older appointments remain unreserved. Permanent registration must leave room for the largest number of trials on any single upcoming date. Converting the prospect releases their hold in the same transaction. To move the class time, cancel the session or close the centre on a reserved date, reschedule or release the trial first. Trial bookings do not create student accounts, fees or attendance records.

## Suppliers and stock

Open **Paiements → Stock**. Stock and supplier balances reflect all recorded movements across months. Use fictional data during the pilot.

1. As director, create a supplier and an article with a unique reference, a sale price in whole DH and a warning threshold. Zero price means internal use. **Prix et seuil** changes future sales only.
2. Choose **Réception** for each item on an invoice. Enter the invoice reference, unit cost, quantity and amount paid for that line. Combine identical items on one line. Each supplier, invoice and item combination can be received once. Enter zero for credit. Only the amount paid becomes an expense. Avoid also entering it manually.
3. Under **Achats**, settle outstanding amounts in one or more payments. **Achats CSV** exports the filtered list. Voiding a supplier payment on the same day before cash close restores the amount due and keeps the delivered stock. Check quantities and costs carefully. The pilot has no supplier invoice reversal or return workflow.
4. Use **Entrée / sortie** with a reason for opening counts, corrections and internal consumption. These movements have no cash effect. Review **Mouvements**, the **Stock faible** filter and **Inventaire CSV** against a physical count.
5. Office staff and directors can choose **Vendre**, select an active student, quantity and payment method, then print the receipt. Each sale covers one product and requires full payment. A director can cancel a sale before same-day cash close to restore the units. Sales appear in cash and bank reports and remain separate from tuition and teacher commissions.

Example: receive three books at 40 DH and pay 20 DH. Stock increases by three and the supplier balance is 100 DH. Paying the balance brings total expenses to 120 DH. Selling one book for 65 DH leaves two in stock and records 65 DH in receipts. The monthly report uses paid purchases without valuing unsold stock.

## Business documents

Open **Paiements → Documents** as director. Choose **Identité du centre** and enter the centre's legal name, address, contacts, ICE, IF, RC and city, professional tax number and optional CNSS. Add a PNG or JPEG logo up to 48,000 bytes and centre-approved registration terms. Each save creates an edition. New receipts and attestations use the edition in force when created. Earlier records without an edition keep the original centre heading.

- **Receipts** remain available for partial collections. Open a receipt to print it or use the 80 mm layout. Directors can issue a numbered invoice for a paid pack, a material sale or fully settled tuition. For monthly tuition, open any dated receipt from the fully paid bill. The invoice combines that month's instalments for the student. Bills with opening debt or undated receipts require separate review.
- **Invoices** require the centre's ICE, IF and professional tax number. Review the buyer name and address, add buyer ICE and external payment reference where applicable, then enter the included VAT amount and the applicable rate or tax wording. The amount entered is subtracted from the paid total to display the pre-tax total. EduMate does not decide tax treatment. A zero amount still requires a note. Issuing a document never records another payment.
- **Registration agreements** are available to the director and reception from **Élèves → student dossier → Contrat d’inscription**. Save student changes first. Review the current classes, regular schedule, base prices or prepaid status and terms. Reductions and individual billing arrangements need separate review. Print for signatures. No electronic signature is collected.
- **History** combines receipts, invoices, agreements and completion attestations. Search by student, number or date. Switch the app language before reprinting. The form labels switch between French and Arabic. User-entered text remains in its original language. Print to PDF using the browser.
- **Numbering** uses separate continuous FAC and INS sequences. Issued invoices and agreements retain their original details. A cancelled underlying receipt flags the invoice for review. Credit notes, invoice correction and tax submission are outside this pilot. Reconcile numbering before resuming after a backup restore.

The invoice template draws on [Moroccan CGI Article 145](https://maloi.ma/fr/law/code-impots/article/145). Validate the centre’s actual tax regime, invoicing dates, document wording and correction process with local professionals before commercial use.

## Monthly accounting

Sign in as director and open **Paiements → Compta**. Select the reporting month. The French reporting screen uses MAD (DH).

- **Flux net** uses dated receipts less paid expenses. Cancelled items and receipts missing a collection date have zero effect. Legacy receipts appear separately for their recorded month.
- **Résultat de gestion estimé** adds back linked teacher payouts and deducts teaching remuneration earned for the month. Enter teacher payouts through payroll. A manually entered salary is treated as an additional expense. Incomplete contracts or unconfirmed sessions can block the estimate. This is a cash-based management measure with a payroll adjustment. It does not accrue unpaid tuition, spread pack income over lessons, calculate tax or produce statutory accounts.
- Compare class and teacher contributions before shared overheads. Review unallocated amounts and provisional payroll before making decisions.
- Check cash dates missing a close and individual count discrepancies. For each of **Carte**, **Virement** and **Chèque**, compare the monthly statement totals for that method with EduMate. Enter incoming and outgoing totals separately, including centimes. Explain differences such as settlement timing. This manual review never posts balancing entries. History retains the operator and time. A changed set of transactions flags the latest review **À revoir**. Use the latest check for each method.
- Download **Journal CSV** for original amounts, separate dated inflows and outflows, and document references. Student references use IDs. **Synthèse CSV** includes expense categories, reconciliation history, cash differences, class and teacher contributions. Filter by section before adding figures because sections describe the same activity from different angles. Keep exports private and validate one full month with the centre accountant.

## Teaching and remuneration

- **Suivi → Séances** lists completed attendance sheets. The director confirms the actual minutes and the teacher who covered the lesson. This action is final in this pilot. Merely taking attendance does not add paid hours.
- **Notes** lets teachers grade their own groups out of 20. Blank entries have no grade. Zero counts toward the average. A director can also enter grades. **Absences** lets office staff prepare a reviewed message and record the result of their follow-up. Nothing is sent automatically.
- **Rémunération → Accord** sets a monthly amount, hourly amount or a percentage of collected tuition. The agreement continues until changed. A teacher sees their own statement. These are internal estimates, not statutory payslips.
- An hourly agreement credits the person who actually taught the lesson. Commissions go to the assigned group teacher. Each new payment allocates its tuition portion to enrolled groups in proportion to listed fees at collection. Opening debt is excluded proportionally. Calculations round to whole DH. Cancelled payments do not count. Receipts predating the allocation feature are excluded and require separate review.
- A recorded advance automatically creates a salary expense. Do not also enter the expense manually. In a later month the director can approve the previous statement once lessons are confirmed. Approval freezes the calculation. Subsequent payments reduce the outstanding amount. Print the statement under **Relevé**.

## Monthly progress and attendance

Open **Suivi → Progression** as a director or teacher. Select a month and optionally a group. The list covers active students in current groups, excludes temporary assignments and uses only the classes visible to that role. It starts with students who may need attention. Select a count to filter or search by name or student number.

- A student appears under **À suivre** after at least two recorded absences in the month, a weighted group average below 10/20, or a drop of at least three points in the overall weighted average compared with the previous calendar month.
- **Prioritaires** includes students with three or more recorded absences, or at least two absences plus a low average or a drop. When present, a dashboard shortcut opens the current month's list. These default thresholds are prompts for a conversation. They do not predict withdrawal or trigger any automatic action.
- Directors can open the latest untreated absence and record a private follow-up. Completing it removes that pending action. The underlying attendance record and the monthly indicators remain unchanged.
- **Activité des professeurs** shows confirmed sessions and minutes, sessions awaiting confirmation and student attendance on confirmed sessions. A confirmed substitute receives the session. Counts come from recorded rolls, so use the planning view to check for missing rolls.
- **Bilan mensuel** compares the selected month with the previous one. Print or save as PDF in French or Arabic. A late arrival counts as attended. Missing marks are excluded, zero counts as a grade and a dash means the measure is unavailable. Check the number of grades before interpreting a change, especially during an incomplete month.
- Families can select a month under **Notes**. This view uses the selected child's own academic history, including previous groups. Staff-only follow-up notes, priority labels and other students' scores are excluded.

## Teacher portal

Select **Professeur** in the demo or sign in with a teacher account. The dashboard links to lesson records, leave requests and personal payments.

1. Record attendance first. In **Suivi → Cahier de textes**, select the month, class and lesson. Write a summary and optionally add homework with a due date. Save a draft or publish it. The director can review and edit entries.
2. Mark work as handed in for each student. Families see published entries for their currently enrolled child when the child appears on that lesson’s attendance sheet, including absences. They see only their child's submission status. Unpublish an entry to hide it from families.
3. In **Suivi → Demandes**, request full days or specific hours and choose applicable weekdays. Only the teacher and director see the request. Withdraw pending requests here. Directors must give a reason for rejection. If approval conflicts with a class, resolve the conflict in the schedule first. Removing an approved block updates the request history.
4. Open **Mes versements** to check earnings and payment history.

Use a connection to the centre server for these features. Offline attendance must sync before the lesson becomes available. Families have read-only access and cannot upload homework.

## Connectivity pilot

**Compte et appareils** lists signed-in sessions. Users can sign out another session or change their password. In **Centre → Équipe → Accès** the director can revoke a specific staff session or set a replacement password after confirming the director password. Password changes invalidate other sessions. The device name is a user-provided label.

### Pair a phone

QR pairing is available in the configured HTTPS pilot. The demo and local HTTP pilot keep pairing disabled. Each person pairs their own account. A director pairing a phone grants the phone director privileges.

1. Open the centre’s HTTPS address on the computer and sign in. Select **Compte et appareils → Associer mon téléphone**. Leave the dialog open.
2. On a phone that can reach the same address, scan the QR in the system camera. Check the centre address and open it in a private device’s regular browser. Enter a recognizable phone name and press **Demander l’accès**.
3. Compare the six digits on both screens. If they differ or you do not recognize the request, choose **Annuler l’association**. Otherwise enter your current password on the computer and select **Le code correspond, autoriser**. The QR invitation lasts at most two minutes. The phone must stay on the page until its dashboard appears.
4. Check the device marked **QR** in the computer’s account dialog. **Déconnecter** revokes that session. Pairing creates an eight-hour browser session. It does not permanently authorize the phone. A restart clears sessions and pending invitations. Offline data cannot be erased remotely while the phone is disconnected.

### Optional private mobile network

Use one running pilot process. Complete first setup on the loopback pilot with fictional data and stop it before switching modes. The launcher uses the same pilot database and backup settings.

1. Install and sign in to Tailscale on the centre computer and test phones. Have the administrator restrict access to authorized devices on TCP 8443. Enable MagicDNS and HTTPS certificates and give the launcher permission to run the Tailscale CLI. Review [Tailscale HTTPS setup](https://tailscale.com/docs/how-to/set-up-https-certificates) first. Certificate issuance exposes the machine’s DNS name in public certificate logs. Choose a neutral name.
2. Run `npm run pilot:mobile` on the computer. EduMate reads the private IPv4 address and DNS name from Tailscale, requests the certificate using the [Tailscale CLI](https://tailscale.com/docs/reference/tailscale-cli), and binds to that private address on port 8443. The launcher removes temporary certificate files after loading them and checks for refreshed certificates daily. Keep the computer awake, connected and running EduMate.
3. Open the printed HTTPS address on the computer and pair the phones. If the address cannot be reached, check both devices’ network membership, HTTPS settings and access to port 8443. For a centre with existing HTTPS infrastructure, use the alternative below.
4. Before rollout, turn off Wi-Fi on a test phone and verify the director dashboard over mobile data. On a second phone, pair a teacher account, prepare today’s attendance, record a roll offline and confirm synchronization after reconnecting. Revoke one session and verify that only the selected phone returns to sign-in. Review network service costs separately.

### Director recovery

In the pilot, sign in as director, open **Compte et appareils → Code de secours**, confirm the current password, then store the one-time code separately from the computer. It is displayed once. A new code or password change invalidates the previous code. On the sign-in page select **Mot de passe oublié ?**, enter the director login, code and replacement password. Successful recovery signs out all director sessions. Sign back in and issue a fresh code. Without a previously issued code there is no self-service recovery. After restoring an older database, generate a replacement code because the snapshot contains the recovery state at backup time.

### Teacher offline attendance

1. In a pilot professor account with lessons today, choose **Préparer l’appel hors connexion**. Use a private device, the root address, a browser supporting service workers and a trusted HTTPS connection or loopback. Choose a separate passphrase of at least 12 characters. Wait for **Appel hors connexion préparé** before disconnecting.
2. Reopen the same address in the same browser profile without network access. Use the offline passphrase and record attendance. Only the downloaded classes for that day are available. Refresh the download when enrolment or scheduling changes.
3. Reconnect and sign in to the same account if prompted. Leave the app open with dialogs closed. Confirm **Appel synchronisé**. If another person edited the roll, open **Comparer** and check the differences before choosing a version. A different date or roster requires office review.

Only static application files enter the service worker cache. The separate encrypted snapshot contains the day's assigned rosters and attendance. It expires at the earlier of session expiry and Casablanca midnight. A manual logout removes it. Revocation cannot reach an offline browser until it reconnects. The server supplies the Casablanca day boundaries for new downloads. The browser clock checks these timestamps offline, so keep both devices’ clocks synchronized. Pending submissions and drafts include student IDs and marks stored locally without encryption, scoped by installation and account. Do not clear site data before syncing. Offline financial operations are unsupported.

### Optional HTTPS for a controlled device test

Use one pilot database per centre. Finish first setup locally and stop the HTTP pilot before running its HTTPS alternative. This project provisions neither hosting nor certificates. Use a hostname resolvable from the test devices, a matching trusted certificate chain and key outside the project, and an explicit interface address. The following example uses placeholders.

```sh
export EDUMATE_ORIGIN=https://pilot.example.org:8443
export EDUMATE_BIND=192.0.2.10
export EDUMATE_CERT=/path/to/fullchain.pem
export EDUMATE_KEY=/path/to/private-key.pem
npm run pilot:https
```

Sign in on each device using the same HTTPS origin. The desktop and phones communicate with the server. Use the phone camera to scan the pairing QR or sign in directly. Do not bypass certificate warnings. The automated test uses a temporary certificate scoped to a loopback test client. No public service has been deployed.

## Limits

Use fictional records only. No tax or statutory payroll processing, post-close or salary corrections, native mobile build or production hosting. Chromium tests simulate mobile widths and connection loss. Two physical phones, staff acceptance and Windows deployment remain unverified. The SQLite API in Node 22 is experimental.

## Quick search and daily shortcuts

Tap the magnifying glass in the header, or press Ctrl+K or Cmd+K outside a dialog. Use the arrow keys to move through results, Enter to open the selected action and Escape to close. Enter in the search field opens the first result. The menu searches the active site's data already loaded for the signed-in role.

- Reception can look up a student by name, guardian, card, exact ID such as `#12`, or phone. Try both `0612345897` and `+212 612 34 58 97` with a fictional matching record. Search ignores accents. Select **Encaisser** beside the correct name and ID, check the instalment and amount, and confirm to open the receipt. The regular payment form also filters its student list.
- Search a group by title, level, teacher or room. **Inscrire dans ce groupe** preselects the group when it has space and has not ended. Check the schedule and fee before saving. Office staff can also find prospects and receipts.
- For teachers, try a roster name and a class title. **Appels à faire** opens the earliest unfinished attendance sheet for today with enrolled students. Sessions with a local submission waiting to sync are excluded. Search for another class to take its attendance directly.
- A director starting a new site can follow the dashboard checklist through teacher, room, group and first enrolment. The checklist reflects saved records and disappears when all four steps are complete.

For acceptance, compare timed enrolment, payment and roll calls with the centre's existing routine. Include similar names, shared family numbers, closed cash days and a change of site. Use fictional records.

## Family payments

1. In **Direction → Paiements → Familles → Relier des élèves**, search by name, phone or student number (for example `#1`). Verify the guardian for each student before linking 2–12 active students from one site. A shared phone number never links records automatically. Use **Dissocier** and create a new group to change membership.
2. **Remise fratrie** lets a director apply a fixed DH discount to one child's current monthly bill at a time. It requires an open till and a standard bill with an outstanding balance. This shortcut applies once. For a recurring discount use [recurring billing](#recurring-billing-and-advances).
3. **Encaisser en famille** lets reception or a director accept one payment method across several tuition bills. Each month starts at its outstanding amount. Enter a smaller amount for a partial payment or zero to skip a line. Check the total before confirming. If any balance has changed, the whole collection fails. A retry with the original request token returns the existing receipt.
4. Print the combined receipt immediately or find it under **Reçus familiaux**. Each line retains its own receipt number and accounting allocation. Use the existing same-day cancellation process on each affected line. Reprints exclude cancelled amounts from the total. Historical receipts remain available to staff after unlinking.
5. For shared parent access, open **Espace familles** and explicitly choose **Parent · Famille** in the recipient list. Check every name before issuing the invitation. A parent can switch children, see the combined outstanding balance and print combined receipt summaries under **Paiements**. Ordinary parent and student invitations still cover one student. Editing any linked profile, archiving, transferring or unlinking ends the link and its shared grants. Recheck the guardian before linking again.
6. **WhatsApp** previews a family balance reminder in French, Arabic or Darija. Every linked student needs recorded consent for the same mobile number. EduMate checks consent and balances again before opening WhatsApp. Review and send manually. The family draft does not mark individual reminders as sent.

## Student and parent portal

In **Direction → Centre → Espace familles**, choose a student, check the recipient's identity, choose **Parent** or **Élève** and select **Créer une invitation**. The same control is available from a student's dossier. Both audiences can see grades and financial information. Issue separate invitations for each recipient. To include siblings in a parent invitation, see [family payments](#family-payments). The first person to activate the link gets access, so present it privately. Never post the QR code or link in a group chat.

On the demo, copy the link to a separate browser on the same computer using fictional records. The demo has a role switcher and must stay local. For a physical phone, first open the pilot using the [private HTTPS setup](#optional-private-mobile-network) and create the invitation from that address. The phone needs connectivity to that server. The portal does not provide public hosting or automatic remote access.

- Scan or open the invitation within ten minutes and tap **Activer mon accès**. Activation is single-use. The device grant lasts up to 30 days. By default the browser keeps access for the tab session. On a private device, opt in to remember the grant and bookmark the resulting page. Use separate bookmarks for individual invitations. A shared parent invitation gives access to all linked siblings from one bookmark.
- Families see the next 14 days, including changed or cancelled classes, recorded attendance, individual grades out of 20, unpaid instalments and printable payment summaries. Cancelled payments are excluded. Official documents remain with reception. Staff follow-up notes and other students' scores are excluded.
- **Annonces** lets the director publish to the active site or a selected group through an inclusive end date. Group visibility follows current membership. Use **Retirer** to withdraw a notice. The portal refreshes every 30 seconds while open. No SMS or push notification is sent.
- Refresh **Accès** to see active grants and pending invitations. **Révoquer** invalidates the selected grant on the next request. Editing the student profile, archiving it or transferring the student invalidates prior grants. Reissue after checking the recipient. **Déconnexion** removes local access and requests revocation. After restoring an older backup, review restored grants and revoke any that should no longer be active.

Before rollout, test two families with similar names, separate sites, a shared phone, a switched class, zero grades, partial payments and corrected receipts. Verify revocation from an actual phone on the intended network and review who should have financial visibility with the centre.

## Daily operations and reminders

Open **Messages → Règles de rappel** as director. Each site keeps its own rules. EduMate recalculates the queue when the office dashboard or message list refreshes. Staff must still verify each recipient and draft, send manually and confirm the send as described in [reviewed messages](#reviewed-messages). No background service sends messages or receives delivery confirmations.

- **Paiement** starts on the due date by default. Set an advance of 0–14 days for upcoming monthly instalments. For an unchanged unpaid instalment the reminder returns once it is due and at least seven days have passed since the last declared send. Set the interval to 1–90 days, or 0 for no automatic repeat. A changed balance generates a fresh draft and settlement removes it.
- **Cours de demain** is optional. Enable it to combine tomorrow's ordinary classes into one draft per student in time order. Closures, cancellations and moved classes use their existing notices. Attendance corrections and recorded follow-ups remove outstanding absence drafts.
- **Fin de pack** uses a date chosen by staff. Open an active pack from **Élèves**, choose **Date de fin du pack** and save a date or clear it. The default warning window is seven days, adjustable from 0–60 days. A dated reminder takes priority over the low-credit draft for positive balances inside the window. Renewing the pack starts a new period without a reminder date. Reversing the renewal restores the previous period's date. The reminder never deducts or forfeits credits.
- **Prêts à vérifier** lists pending drafts with a valid mobile number and recorded agreement. **Contacts à vérifier** lists drafts missing either condition. Counts refer to drafts, so one family may appear more than once.
- **Bilan du jour** on the director dashboard shows the active site's live collections, expenses, net flow, due amounts, attendance, leads and message workload. Copy or print the summary without student names. This view changes with staff corrections and does not archive a daily close.
- The family portal shows due balances, today's absences, schedule changes, tomorrow's classes and pack deadlines on refresh. These in-app reminders operate independently of WhatsApp preferences.

For acceptance, test with fictional recipients at two sites. Change the timetable after preparing a draft, record a partial payment, reverse a renewal and compare the report with the day's registers. Confirm the intervals with the centre before enabling reminders.

## Academic years and report cards

Open **Suivi → Notes**. All academic calendars and promotion records belong to the active site.

1. **Ajouter une année** is available to the director. Check the name, start, first day of semester 2 and inclusive end date. September, February and August are editable defaults. Two semesters are supported. Years cannot overlap or exceed 366 days. Verify before saving because the pilot does not yet edit saved calendars.
2. **Planifier un examen** is available to directors and the assigned teacher. Select an existing lesson date within a configured year. The examination uses that lesson's time, room and teacher. Only one exam can be scheduled per class session. It appears in the staff schedule and the family's 14-day agenda. Remove an ungraded exam before cancelling its session, moving it to another date or closing the centre that day.
3. Enter marks from the exam date onward. **+ Évaluation** also records an ordinary assessment today. The coefficient is an integer from 1 to 100. Existing marks retain coefficient 1. Zero counts and a blank is excluded. Each average is the sum of marks multiplied by their coefficients divided by the sum of those coefficients. For example, 10 with weight 1 and 16 with weight 2 give 14/20. The overall average uses every assessment directly. It does not give equal weight to subjects.
4. Choose **Bulletins** or open a student dossier and select **Bulletin de notes**. Filter by year and semester, then print or use the browser's PDF destination. The report is generated from current data, so corrections change later prints. Teachers see only their authorized roster and groups. The family portal offers the same year and semester filters for the invited student. **Toutes les années** also includes marks outside configured dates.

### Reviewed re-enrolment

After the next academic year begins, the director can open **Suivi → Notes → Réinscription groupée**. The site must also have a previous academic year. Select the original class and an active destination, check the monthly fee and remaining places, review the previous year's class average and select up to 100 students. The source list uses current membership and the student's registration date. Confirm only students who should change classes. There is no automatic pass threshold.

The batch replaces the selected class immediately, preserving other groups, the student ID, earlier grades and previous months' bills. The current month's tuition is recalculated. Paid or adjusted current bills, unsettled pack credits, attendance already recorded for the affected day, timetable conflicts, insufficient capacity or stale records can block the batch. A failed batch rolls back all its changes. Review the cause and reopen the selection. The student's report screen lists completed transfers and the staff member who recorded them. As with other dossier changes, issue fresh family invitations after transfer.

Before rollout, check the calendar, averaging policy, report layout and fee transition with a centre using fictional records. Test a semester boundary, a missed exam, corrections, partial payments and a mixed group of returning students.
