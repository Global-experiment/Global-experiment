import { Module } from "@nestjs/common";
import { APP_CONFIG } from "../common/config/config.module.js";
import type { AppConfig } from "../common/config/env.js";
import { SiteOriginGuard } from "../common/site-origin.guard.js";
import { FeedbackAdminController, FeedbackPublicController } from "./feedback.controller.js";
import { FeedbackRepository } from "./feedback.repository.js";
import { FeedbackService } from "./feedback.service.js";
import { AnthropicQualificationProvider } from "./qualification/anthropic.provider.js";
import { FakeQualificationProvider } from "./qualification/fake.provider.js";
import { ProviderFailure, QUALIFICATION_PROVIDER, type QualificationProvider } from "./qualification/provider.js";
import { QualificationQueue } from "./qualification/qualification.queue.js";
import { QualificationService } from "./qualification/qualification.service.js";
import { TurnstileService } from "./turnstile.service.js";

/**
 * The AI provider (ADR 025): the fake one under AI_QUALIFICATION_FIXTURE (tests only), Anthropic with a key.
 * Without either, the setting is off (the configuration refuses "on" without a key), so nothing ever calls it.
 */
function qualificationProvider(config: AppConfig): QualificationProvider {
  const settings = config.aiQualification;
  if (settings.fixture) return new FakeQualificationProvider();
  if (settings.apiKey) return new AnthropicQualificationProvider(settings.apiKey);
  return {
    complete: () => Promise.reject(new ProviderFailure("provider_rejected")),
  };
}

/** Feedbacks and issues (roadmap §2 item 1): the public composers' intake, the admin's qualification, and the AI's. */
@Module({
  controllers: [FeedbackPublicController, FeedbackAdminController],
  providers: [
    FeedbackRepository,
    FeedbackService,
    TurnstileService,
    SiteOriginGuard,
    QualificationQueue,
    QualificationService,
    { provide: QUALIFICATION_PROVIDER, inject: [APP_CONFIG], useFactory: qualificationProvider },
  ],
})
export class FeedbackModule {}
