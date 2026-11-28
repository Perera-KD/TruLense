# trulense
### The Gap Between Promise and Reality

trulense is an AI-powered consumer transparency platform that aims to help people compare what companies promise with what customers actually experience.

## The Problem

Advertisements and product pages highlight a company's best claims. Customer reviews and other public evidence can tell a different story. Finding and comparing that information takes time.

## Our Solution

trulense aims to bring company claims and customer experiences together to help users:

- Explore what companies promise.
- Examine customer experiences and supporting evidence.
- Identify recurring patterns and contradictions.
- Compare positive and negative feedback.
- Understand where promises match—or differ from—reported experiences.

## The Promise Gap Score

A central feature will be the **Promise Gap Score**: an evidence-linked indicator of the difference between a company's promises and customer experiences.

The score will be explainable, with supporting evidence and reasoning. It is a project metric, not a definitive judgment about a company.

## Planned Technology

- **AWS Amplify** — frontend hosting and deployment.
- **Amazon API Gateway** — backend API access.
- **AWS Lambda** — serverless processing.
- **Amazon DynamoDB** — data storage.
- **Amazon Bedrock** — AI-powered analysis and summaries.
- **Amazon CloudWatch** — monitoring and logs.

These technologies are planned and will be integrated as development progresses.

## Project Status

**Phase 2 (Local Full-Stack Foundation).** Includes a React + TypeScript + Vite + Tailwind CSS frontend, a locally runnable Node.js REST API (`/api/v1/*`), shared deterministic Promise Gap Score logic, mock AI analysis boundary, local JSON persistence, and AWS SAM IaC blueprints (`infra/template.yaml`, not deployed).

## Documentation

- [Architecture & Well-Architected Review](docs/ARCHITECTURE.md)
- [REST API v1 Specification](docs/API.md)
- [Local Development Guide](DEVELOPMENT.md)
- [Testing Guide](docs/TESTING.md)
- [Architecture Decision Records](docs/adr/)

## Core Principles

- **Evidence first:** Make sources visible.
- **Balanced analysis:** Consider both positive and negative experiences.
- **Transparency:** Explain how results are generated.
- **Fairness:** Distinguish opinions from verified facts.
- **Responsible AI:** Acknowledge uncertainty and limitations.

## Roadmap

1. Build the initial website.
2. Create company and product submission functionality.
3. Gather and organize relevant evidence.
4. Implement AI-assisted analysis using Amazon Bedrock.
5. Develop and test the Promise Gap Score.
6. Deploy and monitor the application on AWS.
7. Run the AWS Well-Architected review, implement at least one recommendation, and document the improvement.


**trulense — Look beyond the promise.**
