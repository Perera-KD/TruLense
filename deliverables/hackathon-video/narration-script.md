# TruLense — Complete Narration Script (2:48 Runtime)

**Total Speech Duration:** 163.37 seconds (2m 43s)  
**Total Video Duration (with transitions & closing hold):** ~167.8 seconds (2m 48s)  
**Voice:** Neural TTS (`en-US-AndrewNeural`, +4% rate) with burned-in English subtitles (`.srt`) and subtle original ambient pad.

---

### [0:00 – 0:18] Scene 1: The Problem
> How do you know whether a company's promises match what its customers actually experience? Marketing pages highlight best-case claims, while real customer friction—billing surprises, slow support, and policy gaps—stays scattered across forums and fine print. Consumers shouldn't have to piece that together alone.

### [0:18 – 0:42] Scene 2: The Solution (Live Product)
> Meet TruLense. Don't just read what companies promise—see how those promises compare with customer evidence. TruLense organizes advertised claims alongside positive and negative customer experiences, scores each claim as fulfilled, partial, contradicted, or insufficient, and calculates a transparent Promise Gap Score using a deterministic, versioned algorithm—without relying on black-box AI.

### [0:42 – 1:07] Scene 3: The AWS Architecture
> Under the hood, TruLense runs on a cost-conscious AWS serverless architecture: a React frontend on AWS Amplify Hosting, Amazon Cognito for contributor authentication, API Gateway HTTP API routing to three Node.js 22 Lambda functions on Graviton2, and an on-demand DynamoDB single-table store—all defined in AWS SAM with CloudWatch monitoring.

### [1:07 – 1:35] Scene 4: The Review Finding (F-03)
> To harden the workload before judging, we ran the Agent Toolkit Well-Architected Review skill against our codebase, SAM template, and live AWS account. Across 12 findings, one High-severity security gap stood out: F-03. Our moderation Lambda needed to query DynamoDB's GSI1 index, but both the Lambda permissions boundary and the function's IAM policy only listed the base table ARN—creating an authorization gap that could block moderation.

### [1:35 – 1:56] Scene 5A: The Before-and-After Fix
> We prioritized F-03 because it directly protected a core trust workflow. Before the fix, the permissions boundary and moderation policy omitted the GSI1 index ARN. We updated TruLenseLambdaPermissionsBoundary to version 3 and added the GSI1 resource ARN to ModerateEvidenceFunction in our SAM template, then deployed to AWS.

### [1:56 – 2:14] Scene 5B: Post-Deploy Verification
> Post-deploy IAM policy simulation returned allowed for GSI1 queries, our live API returned HTTP 200, and end-to-end contributor submission and moderator approval succeeded—persisting the approved test record in DynamoDB without altering the deterministic demo score.

### [2:14 – 2:36] Scene 6: Real Product Demonstration & Impact
> Back in the live Amplify app, consumers can compare brands side by side, toggle Blind Comparison Mode to reduce brand bias, and even inspect TruLense's own self-audit. Fixing F-03 ensures that when real contributors submit evidence and moderators verify it, the moderation queue works reliably under least-privilege IAM—turning architectural rigor into consumer trust.

### [2:36 – 2:48] Scene 7: Closing Pitch
> TruLense brings company promises and customer evidence together, so consumers can make more informed decisions. We didn't just build a product. We used the review to make the product stronger.
