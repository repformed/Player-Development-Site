# Repformed parent verification rehearsal

Fictional accounts only. The 15-minute request window and one-day simulated permission are test values. Keep all call functions private. No live calls, child registration, real identity collection or outbound messages are enabled.

## Practice notice for the parent

You’re practicing with a fictional family. No child needs to be present. Please keep the camera on the adult only. Do not show an ID, school record, password or payment card. We do not need a child’s real name or email.

If you decide to continue, choose each permission separately.

* **Child sign-in** would let your athlete use a parent-managed login. Repformed would use a nickname, age group, position, lesson activity, quiz scores and practice progress to assign training and show progress to you and authorized staff.
* **Parent updates** would let Repformed send progress information to your confirmed parent account. You can leave updates off.

Neither choice grants access to a child’s camera or permits uploads, public sharing or marketing. You can stop now, cancel the request before it is used or withdraw permissions under Family controls. Withdrawal keeps the training record and subscription. Deletion is a separate request.

## Reviewer script

1. Use a private session with recording, transcription and meeting assistants disabled. Stop if these conditions cannot be met. Never ask for a password or login code.
2. Ask the adult to read their single-use review request reference from their signed-in parent account. Use only the dedicated review reference. Ask them to confirm that they are the parent or legal guardian. End the check if unsure.
3. Ask “What does a child sign-in let your athlete do?” and “Do you want progress messages sent to your parent account?” Answer questions before asking for affirmative choices. Read each choice back separately. Never infer a yes from payment, attendance or silence.
4. Record the notice version and choices independently. If they differ, stop and have the parent start a new request. Do not change the parent's choices. Cancel if they decline. Never save a photo, recording, transcript or document.
5. Demonstrate how to withdraw. A completed verification cannot turn on youth enrollment or video access.

## Verification

Run `node backend/review/fictional-guardian-local.mjs` from the repository root. Hosted rehearsal runs both SQL files inside one transaction ending in rollback. Use only the isolated fictional project. The local synthetic minor tests also check redemption and withdrawal. No production deployment.

Before live use, provide an approved direct notice and privacy link, real contact and deletion process, documented recipients, retention and deletion deadlines, a reviewed video service, trained staff and authenticated interfaces for both parties. Bind each real approval to a single intended enrollment and obtain a fresh confirmation for material changes. Validate the process with counsel. See [16 CFR 312.4](https://www.law.cornell.edu/cfr/text/16/312.4) and [16 CFR 312.5](https://www.law.cornell.edu/cfr/text/16/312.5).
