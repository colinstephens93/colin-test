import { ticketResolvers } from './ticketResolvers.js';
import { kbResolvers } from './kbResolvers.js';
import { userResolvers } from './userResolvers.js';
import { changeResolvers } from './changeResolvers.js';
import { problemResolvers } from './problemResolvers.js';
import { reportingResolvers } from './reportingResolvers.js';
import { notificationResolvers } from './notificationResolvers.js';
import { assetResolvers } from './assetResolvers.js';
import { routingResolvers } from './routingResolvers.js';
import { virtualAgentResolvers } from './virtualAgentResolvers.js';

export const typeDefs = `#graphql

  # ─── Enums ────────────────────────────────────────────────────────────────

  enum TicketStatusEnum {
    OPEN
    IN_PROGRESS
    PENDING_USER_RESPONSE
    RESOLVED
    CLOSED
  }

  enum TicketPriorityEnum {
    CRITICAL
    HIGH
    MEDIUM
    LOW
  }

  enum SLAStatusEnum {
    ON_TRACK
    AT_RISK
    BREACHED
    PAUSED
    UNKNOWN
  }

  enum SortDirection {
    ASC
    DESC
  }

  enum AuditActorKind {
    HUMAN
    AI_SYSTEM
  }

  enum TicketAiOverrideField {
    CATEGORY
    ASSIGNMENT
    PRIORITY
  }

  enum UserRole {
    ADMIN
    AGENT
    USER
    READ_ONLY
  }

  enum UserStatus {
    ACTIVE
    DEACTIVATED
  }

  enum SsoMode {
    DISABLED
    ALONGSIDE_PASSWORD
    SOLE_METHOD
  }

  enum UserSortField {
    EMAIL
    CREATED_AT
    ROLE
  }

  enum ChangeType {
    STANDARD
    NORMAL
    EMERGENCY
  }

  enum ChangeStatus {
    DRAFT
    SUBMITTED
    UNDER_REVIEW
    APPROVED
    REJECTED
    IN_IMPLEMENTATION
    CLOSED
  }

  enum ChangeApprovalDecision {
    APPROVED
    REJECTED
  }

  enum AssetLifecycleStatus {
    IN_STOCK
    IN_USE
    IN_MAINTENANCE
    RETIRED
    DISPOSED
  }

  enum AssetSortField {
    NAME
    CATEGORY
    STATUS
    ASSIGNED_USER
    UPDATED_AT
  }

  enum ChangeSortField {
    PLANNED_START
    TITLE
    CREATED_AT
  }

  enum ProblemStatus {
    OPEN
    UNDER_INVESTIGATION
    KNOWN_ERROR
    RESOLVED
    CLOSED
  }

  # ─── Reference types ──────────────────────────────────────────────────────

  type TicketCategory {
    id: ID!
    name: String!
    slug: String
    isActive: Boolean!
    createdAt: String!
    updatedAt: String!
  }

  type AuditEntry {
    id: ID!
    entityType: String!
    entityId: String!
    action: String!
    actorId: String!
    actorName: String
    """Distinguishes AI system actions from human actors in the audit trail."""
    actorKind: AuditActorKind!
    """Confidence score for AI-attributed actions (0–1), when recorded."""
    aiConfidence: Float
    """Logical AI feature area (e.g. classification, routing), when recorded."""
    aiFeature: String
    previousValues: String!
    newValues: String!
    occurredAt: String!
  }

  type AuditEntryPage {
    items: [AuditEntry!]!
    totalCount: Int!
    page: Int!
    pageSize: Int!
  }

  type User {
    id: ID!
    email: String!
    name: String!
    role: UserRole!
    status: UserStatus!
    timezone: String!
    lockedAt: String
    forceResetAt: String
    failedLoginCount: Int!
    hasPassword: Boolean!
    ssoSubject: String
    createdBy: ID
    createdAt: String!
    updatedAt: String!
  }

  type UserPage {
    items: [User!]!
    totalCount: Int!
    page: Int!
    pageSize: Int!
  }

  type SystemConfig {
    lockoutThreshold: Int!
    ssoMode: SsoMode!
    cognitoUserPoolId: String
    cognitoClientId: String
    cognitoDomain: String
    updatedAt: String!
  }

  input UserFilterInput {
    search: String
    role: UserRole
    status: UserStatus
  }

  input UserSortInput {
    field: UserSortField
    direction: SortDirection
  }

  input CreateUserInput {
    name: String!
    email: String!
    role: UserRole!
    password: String
  }

  input UpdateUserInput {
    name: String
    email: String
    role: UserRole
  }

  input UpdateMyProfileInput {
    name: String
    timezone: String
  }

  input UpdateSystemConfigInput {
    lockoutThreshold: Int
    ssoMode: SsoMode
    cognitoUserPoolId: String
    cognitoClientId: String
    cognitoDomain: String
  }

  type ChangeRequestUser {
    id: ID!
    email: String!
    name: String!
  }

  type LinkedAsset {
    id: ID!
    assetNumber: String!
    name: String!
    category: String!
    lifecycleStatus: AssetLifecycleStatus!
  }

  type ChangeApprovalRecord {
    id: ID!
    decision: ChangeApprovalDecision!
    reason: String
    approver: ChangeRequestUser!
    createdAt: String!
  }

  type ChangeRequest {
    id: ID!
    publicNumber: String!
    title: String!
    description: String!
    changeType: ChangeType!
    reason: String!
    riskAssessment: String
    rollbackPlan: String
    plannedStart: String!
    plannedEnd: String!
    status: ChangeStatus!
    requestor: ChangeRequestUser!
    templateId: ID
    outcomeNotes: String
    submittedAt: String
    statusChangedAt: String
    linkedAssets: [LinkedAsset!]!
    approvals: [ChangeApprovalRecord!]!
    createdAt: String!
    updatedAt: String!
  }

  type ChangeRequestPage {
    items: [ChangeRequest!]!
    totalCount: Int!
    page: Int!
    pageSize: Int!
  }

  type ChangeTemplate {
    id: ID!
    name: String!
    title: String!
    description: String!
    reason: String!
    riskAssessment: String
    rollbackPlan: String
    isActive: Boolean!
    createdAt: String!
    updatedAt: String!
  }

  type ChangeRequestPrefill {
    title: String!
    description: String!
    reason: String!
    riskAssessment: String
    rollbackPlan: String
    changeType: ChangeType!
    templateId: ID!
  }

  type ChangeApproverGroup {
    changeType: ChangeType!
    approvalThreshold: Int!
    approvers: [ChangeRequestUser!]!
    updatedAt: String!
  }

  type ChangeApproverConfig {
    normal: ChangeApproverGroup!
    emergency: ChangeApproverGroup!
  }

  input ChangeFilterInput {
    search: String
    status: ChangeStatus
    changeType: ChangeType
    requestorId: ID
    plannedStartFrom: String
    plannedStartTo: String
  }

  input ChangeSortInput {
    field: ChangeSortField
    direction: SortDirection
  }

  input CreateChangeRequestInput {
    title: String!
    description: String!
    changeType: ChangeType!
    reason: String!
    riskAssessment: String
    rollbackPlan: String
    plannedStart: String!
    plannedEnd: String!
    templateId: ID
  }

  input UpdateChangeRequestInput {
    title: String
    description: String
    reason: String
    riskAssessment: String
    rollbackPlan: String
    plannedStart: String
    plannedEnd: String
  }

  input CreateChangeTemplateInput {
    name: String!
    title: String
    description: String
    reason: String
    riskAssessment: String
    rollbackPlan: String
  }

  input UpdateChangeTemplateInput {
    name: String
    title: String
    description: String
    reason: String
    riskAssessment: String
    rollbackPlan: String
    isActive: Boolean
  }

  input PaginationInput {
    page: Int
    pageSize: Int
  }

  input OverrideTicketAiInput {
    ticketId: ID!
    field: TicketAiOverrideField!
    """Use with field CATEGORY — omit or null to clear category."""
    categoryId: ID
    """Use with field ASSIGNMENT — must be a valid agent user id."""
    agentId: ID
    """Use with field PRIORITY."""
    priority: TicketPriorityEnum
    """Optional link to a prior AI audit row this override supersedes."""
    supersedesAuditEntryId: ID
  }

  # ─── Attachments ─────────────────────────────────────────────────────────

  type TicketAttachment {
    id: ID!
    ticketId: ID!
    filename: String!
    mimeType: String!
    sizeBytes: Int!
    storageKey: String!
    uploadedBy: String!
    uploadedAt: String!
  }

  input AttachmentInput {
    filename: String!
    mimeType: String!
    sizeBytes: Int
    storageKey: String!
  }

  # ─── Ticket AI (classification / summarization) ────────────────────────────

  type CategorySuggestion {
    categoryId: ID!
    categoryName: String!
    """Confidence between 0 and 1 surfaced for REQ-AI-003."""
    confidence: Float!
    """Advisory priority — not applied to the ticket automatically (REQ-TCR-001.2)."""
    suggestedPriority: TicketPriorityEnum
    suggestedPriorityConfidence: Float
  }

  type RoutingRuleAssignee {
    id: ID!
    email: String!
    name: String!
  }

  type RoutingRule {
    id: ID!
    category: TicketCategory!
    assignee: RoutingRuleAssignee
    teamName: String
    isEnabled: Boolean!
    createdAt: String!
    updatedAt: String!
  }

  input CreateRoutingRuleInput {
    categoryId: ID!
    assigneeId: ID
    teamName: String
  }

  input UpdateRoutingRuleInput {
    assigneeId: ID
    teamName: String
  }

  # ─── SLA Config ───────────────────────────────────────────────────────────

  type SLAPolicy {
    id: ID!
    priority: TicketPriorityEnum!
    responseTimeHours: Int!
    resolutionTimeHours: Int!
    effectiveFrom: String!
    createdBy: String!
    createdAt: String!
  }

  type SLAPolicyConfig {
    policies: [SLAPolicy!]!
    escalationThresholdPercent: Int!
    unassignedEscalationThresholdHours: Int!
  }

  input SLAPolicyInput {
    priority: TicketPriorityEnum!
    responseTimeHours: Int!
    resolutionTimeHours: Int!
  }

  input SLAPolicyConfigInput {
    policies: [SLAPolicyInput!]
    escalationThresholdPercent: Int
    unassignedEscalationThresholdHours: Int
  }

  # ─── Comments ─────────────────────────────────────────────────────────────

  type TicketComment {
    id: ID!
    ticketId: ID!
    body: String!
    isInternal: Boolean!
    authorId: String!
    createdAt: String!
  }

  input AddCommentInput {
    ticketId: ID!
    body: String!
    isInternal: Boolean
  }

  # ─── CSAT ─────────────────────────────────────────────────────────────────

  type CSATResponse {
    id: ID!
    ticketId: ID!
    closureNumber: Int!
    rating: Int!
    comment: String
    submittedAt: String!
  }

  type CSATConfig {
    csatEnabled: Boolean!
  }

  # ─── Closure config ───────────────────────────────────────────────────────

  type ClosureConfig {
    autoCloseBusinessDays: Int!
    csatEnabled: Boolean!
  }

  # ─── Holidays ─────────────────────────────────────────────────────────────

  type Holiday {
    id: ID!
    date: String!
    label: String!
    createdBy: String!
    createdAt: String!
  }

  # ─── Workload ─────────────────────────────────────────────────────────────

  type WorkloadSummary {
    agentId: ID!
    agentName: String!
    openTicketCount: Int!
  }

  # ─── Deflection ───────────────────────────────────────────────────────────

  type DeflectionEvent {
    id: ID!
    userId: String!
    articleId: String!
    queryText: String!
    occurredAt: String!
  }

  # ─── Knowledge Base (WO-12 search + admin metrics) ───────────────────────

  type KBSearchCategoryRef {
    id: ID!
    name: String!
  }

  type KBSearchAuthorRef {
    id: ID!
    email: String!
  }

  type KBSearchHit {
    id: ID!
    number: String!
    title: String!
    articleType: String!
    status: String!
    category: KBSearchCategoryRef
    tags: [String!]!
    excerpt: String!
    updatedAt: String!
    author: KBSearchAuthorRef
  }

  input KBSearchFilters {
    categoryId: ID
    articleType: String
    status: String
    updatedAfter: String
    updatedBefore: String
  }

  type KBSearchResultPage {
    items: [KBSearchHit!]!
    totalCount: Int!
    page: Int!
    pageSize: Int!
    suggestions: [String!]!
  }

  type KBMetricsArticleRef {
    id: ID!
    number: String!
    title: String!
  }

  type KBTopViewedStat {
    article: KBMetricsArticleRef!
    viewCount: Int!
  }

  type KBFeedbackTrendStat {
    article: KBMetricsArticleRef!
    helpfulCount: Int!
    notHelpfulCount: Int!
    netScore: Int!
  }

  type KBCoverageGapStat {
    article: KBMetricsArticleRef!
    reason: String!
  }

  type KBAdminMetricsPayload {
    topViewed: [KBTopViewedStat!]!
    deflectionCount: Int!
    feedbackTrends: [KBFeedbackTrendStat!]!
    coverageGaps: [KBCoverageGapStat!]!
  }

  # ─── Knowledge Base article management (WO-13) ────────────────────────────

  enum KBFeedbackRating {
    HELPFUL
    NOT_HELPFUL
  }

  input KBAttachmentInput {
    filename: String!
    mimeType: String!
    storageKey: String!
    extractedText: String
  }

  input CreateKbArticleInput {
    categoryId: ID!
    """Must be Solution | How-To Guide | Known Error | FAQ."""
    articleType: String!
    title: String
    body: String
    tags: [String!]
    expiresAt: String
    reviewDueAt: String
    attachments: [KBAttachmentInput!]
  }

  input UpdateKbArticleInput {
    categoryId: ID
    articleType: String
    title: String
    body: String
    tags: [String!]
    expiresAt: String
    reviewDueAt: String
    attachments: [KBAttachmentInput!]
  }

  type KBUserEmailRef {
    id: ID!
    email: String!
  }

  type KBCategoryRef {
    id: ID!
    name: String!
  }

  type KBArticleFile {
    id: ID!
    filename: String!
    mimeType: String!
    extractedText: String
    uploadedBy: ID!
    uploadedAt: String!
  }

  type KBArticleVersion {
    id: ID!
    articleId: ID!
    versionNumber: Int!
    title: String!
    body: String!
    tags: [String!]!
    editorId: ID!
    editorEmail: String
    createdAt: String!
  }

  type KBFeedbackUpsertPayload {
    helpfulCount: Int!
    notHelpfulCount: Int!
    """True when article was auto-flagged for review per threshold."""
    flaggedForReview: Boolean!
    feedbackFlagThreshold: Int!
  }

  type KBTicketKbLink {
    articleId: ID!
    number: String!
    title: String!
    status: String!
    linkedAt: String!
  }

  type ProblemUserRef {
    id: ID!
    email: String!
    name: String!
  }

  type ProblemTicketLink {
    id: ID!
    publicNumber: String!
    number: String!
    title: String!
    status: String!
  }

  type TicketProblemLink {
    id: ID!
    publicNumber: String!
    number: String!
    title: String!
    status: ProblemStatus!
    workaround: String
  }

  type ProblemRecord {
    id: ID!
    publicNumber: String!
    title: String!
    description: String!
    status: ProblemStatus!
    category: TicketCategory!
    creator: ProblemUserRef!
    owner: ProblemUserRef
    rootCause: String
    workaround: String
    resolutionDescription: String
    statusChangedAt: String
    linkedTickets: [ProblemTicketLink!]!
    createdAt: String!
    updatedAt: String!
  }

  type ProblemRecordPage {
    items: [ProblemRecord!]!
    totalCount: Int!
    page: Int!
    pageSize: Int!
  }

  input ProblemFilterInput {
    status: ProblemStatus
    categoryId: ID
    ownerId: ID
    createdFrom: String
    createdTo: String
  }

  input CreateProblemRecordInput {
    title: String!
    description: String!
    categoryId: ID!
  }

  input UpdateProblemRecordInput {
    title: String
    description: String
    workaround: String
    rootCause: String
  }

  # ─── Reporting & analytics (WO #25) ───────────────────────────────────────

  enum ReportPeriod {
    TODAY
    LAST_7_DAYS
    LAST_30_DAYS
    LAST_90_DAYS
    CUSTOM
  }

  input ReportFilterInput {
    dateRangePreset: ReportPeriod
    startDate: String
    endDate: String
    priority: TicketPriorityEnum
    categoryId: ID
    agentId: ID
  }

  type DashboardMetrics {
    openTicketCount: Int!
    backlogSize: Int!
    ticketsCreatedInPeriod: Int!
    ticketsClosedInPeriod: Int!
    avgFirstResponseTime: Float
    avgMttr: Float
    slaComplianceRate: Float!
    unassignedTicketCount: Int!
  }

  type TicketVolumeTrendPoint {
    bucket: String!
    created: Int!
    closed: Int!
  }

  type TicketVolumeReport {
    totalSubmitted: Int!
    totalClosed: Int!
    backlogSize: Int!
    trend: [TicketVolumeTrendPoint!]!
  }

  type SLAPriorityBreakdown {
    priority: TicketPriorityEnum!
    complianceRate: Float!
    breachCount: Int!
  }

  type SLABreachedTicket {
    id: ID!
    title: String!
    priority: TicketPriorityEnum!
    breachedAt: String!
  }

  type SLAPerformanceReport {
    complianceRate: Float!
    breachCount: Int!
    atRiskCount: Int!
    avgFirstResponseTime: Float
    avgResolutionTime: Float
    byPriority: [SLAPriorityBreakdown!]!
    breachedTickets: [SLABreachedTicket!]!
  }

  type AgentPerformanceRow {
    agentId: ID!
    agentName: String!
    ticketsResolved: Int!
    avgHandleTime: Float
    avgMttr: Float
    avgCsatScore: Float
    openTicketCount: Int!
  }

  type AgentPerformanceReport {
    agents: [AgentPerformanceRow!]!
  }

  type CSATTrendPoint {
    bucket: String!
    avgScore: Float
  }

  type QualityCategoryBreakdown {
    category: String!
    fcrRate: Float!
    reopenRate: Float!
    escalationRate: Float!
  }

  type CSATResponseRow {
    ticketId: ID!
    rating: Int!
    comment: String
    submittedAt: String!
  }

  type QualityReport {
    fcrRate: Float!
    reopenRate: Float!
    escalationRate: Float!
    overallCsatScore: Float
    csatTrend: [CSATTrendPoint!]!
    categoryBreakdown: [QualityCategoryBreakdown!]!
    csatResponses: [CSATResponseRow!]!
  }

  type KBTopArticle {
    articleId: ID!
    title: String!
    viewCount: Int!
  }

  type KBFeedbackTrendPoint {
    bucket: String!
    avgRating: Float
  }

  type KBLowPerformingArticle {
    articleId: ID!
    title: String!
    viewCount: Int!
    avgRating: Float
  }

  type KBUsageReport {
    topViewedArticles: [KBTopArticle!]!
    deflectionCount: Int!
    feedbackTrend: [KBFeedbackTrendPoint!]!
    lowPerformingArticles: [KBLowPerformingArticle!]!
  }

  # ─── Asset management (WO #28) ────────────────────────────────────────────

  input AssetFilterInput {
    search: String
    categoryId: ID
    lifecycleStatus: AssetLifecycleStatus
    assignedUserId: ID
    assignedDepartmentId: ID
    includeDeleted: Boolean
  }

  input AssetSortInput {
    field: AssetSortField
    direction: SortDirection
  }

  input CreateAssetInput {
    name: String!
    categoryId: ID!
    uniqueIdentifier: String!
    manufacturer: String!
    model: String!
    lifecycleStatus: AssetLifecycleStatus!
    notes: String
  }

  input UpdateAssetInput {
    name: String
    categoryId: ID
    uniqueIdentifier: String
    manufacturer: String
    model: String
    lifecycleStatus: AssetLifecycleStatus
    notes: String
  }

  type AssetCategory {
    id: ID!
    name: String!
    createdAt: String!
  }

  type Department {
    id: ID!
    name: String!
    createdAt: String!
  }

  type AssetUserRef {
    id: ID!
    email: String!
    name: String!
  }

  type AssetLinkedTicket {
    id: ID!
    publicNumber: String!
    title: String!
    status: String!
    createdAt: String!
  }

  type AssetLinkedChangeRecord {
    id: ID!
    publicNumber: String!
    title: String!
    status: String!
    plannedStart: String!
  }

  type Asset {
    id: ID!
    systemAssetId: String!
    name: String!
    category: AssetCategory!
    uniqueIdentifier: String!
    manufacturer: String!
    model: String!
    lifecycleStatus: AssetLifecycleStatus!
    assignedUser: AssetUserRef
    department: Department
    assignedAt: String
    notes: String
    deletedAt: String
    linkedTickets: [AssetLinkedTicket!]!
    linkedChangeRecords: [AssetLinkedChangeRecord!]!
    createdAt: String!
    updatedAt: String!
  }

  type AssetPage {
    items: [Asset!]!
    totalCount: Int!
    page: Int!
    pageSize: Int!
  }

  type AssetMutationPayload {
    asset: Asset!
    duplicateWarning: String
  }

  # ─── Notifications (WO #15) ───────────────────────────────────────────────

  input NotificationFilterInput {
    read: Boolean
    eventType: String
    search: String
  }

  type Notification {
    id: ID!
    userId: ID!
    eventType: String!
    summary: String!
    entityId: ID
    entityType: String
    recordLink: String
    isRead: Boolean!
    createdAt: String!
  }

  type NotificationPage {
    items: [Notification!]!
    totalCount: Int!
    page: Int!
    pageSize: Int!
  }

  type VirtualAgentResponse {
    answer: String!
    sourceArticles: [KBArticle!]!
  }

  type ConversationFlowStep {
    prompt: String!
    response: String!
  }

  type ConversationFlow {
    id: ID!
    name: String!
    description: String!
    intentKeywords: [String!]!
    steps: [ConversationFlowStep!]!
    isEnabled: Boolean!
    createdAt: String!
    updatedAt: String!
  }

  input ConversationFlowStepInput {
    prompt: String!
    response: String!
  }

  input CreateConversationFlowInput {
    name: String!
    description: String
    intentKeywords: [String!]!
    steps: [ConversationFlowStepInput!]!
  }

  input UpdateConversationFlowInput {
    name: String
    description: String
    intentKeywords: [String!]
    steps: [ConversationFlowStepInput!]
  }

  enum VirtualAgentSessionOutcome {
    RESOLVED
    ESCALATED
    ABANDONED
  }

  type VirtualAgentTranscriptEntry {
    role: String!
    text: String!
    at: String
    source: String
    flowId: ID
    stepIndex: Int
    sourceArticleIds: [ID!]
  }

  type VirtualAgentSession {
    id: ID!
    userId: ID!
    outcome: VirtualAgentSessionOutcome
    ticketId: ID
    flow: ConversationFlow
    flowStepIndex: Int
    transcript: [VirtualAgentTranscriptEntry!]!
    deflectionEventId: ID
    startedAt: String!
    endedAt: String
  }

  type VirtualAgentMessagePayload {
    session: VirtualAgentSession!
    answer: String!
    sourceArticles: [KBArticle!]!
    activeFlow: ConversationFlow
    flowComplete: Boolean!
  }

  type VirtualAgentEscalationDraft {
    title: String!
    description: String!
  }

  type VirtualAgentEscalationPayload {
    session: VirtualAgentSession!
    suggestedTicket: VirtualAgentEscalationDraft!
  }

  type VirtualAgentSessionReport {
    period: ReportPeriod!
    totalSessions: Int!
    resolvedCount: Int!
    escalatedCount: Int!
    abandonedCount: Int!
    selfResolutionRate: Float!
  }

  input VirtualAgentSessionFilterInput {
    outcome: VirtualAgentSessionOutcome
    userId: ID
  }

  type KBArticle {
    id: ID!
    number: String!
    title: String!
    body: String!
    articleType: String!
    status: String!
    category: KBCategoryRef!
    tags: [String!]!
    author: KBUserEmailRef
    reviewer: KBUserEmailRef
    reviewDueAt: String
    expiresAt: String
    flaggedForReview: Boolean!
    lastReviewComment: String
    currentVersion: Int!
    helpfulCount: Int!
    notHelpfulCount: Int!
    feedbackFlagThreshold: Int!
    createdAt: String!
    updatedAt: String!
    attachments: [KBArticleFile!]!
  }

  # ─── Ticket ───────────────────────────────────────────────────────────────

  type Ticket {
    id: ID!
    publicNumber: String!
    title: String!
    description: String!
    submitterRef: String!
    status: TicketStatusEnum!
    priority: TicketPriorityEnum!
    category: TicketCategory
    assignedTo: String
    resolutionSummary: String
    slaResponseDueAt: String
    slaResolutionDueAt: String
    slaPausedAt: String
    slaStatus: SLAStatusEnum
    slaRespondedAt: String
    slaResponseBreachedAt: String
    slaResolutionBreachedAt: String
    resolvedAt: String
    autoCloseAt: String
    closedAt: String
    createdAt: String!
    updatedAt: String!
    closureNumber: Int!
    needsManualTriage: Boolean!
    routedTeamName: String
    aiSuggestedPriority: TicketPriorityEnum
    aiSuggestedPriorityConfidence: Float
    attachments: [TicketAttachment!]!
    comments: [TicketComment!]!
    linkedKbArticles: [KBTicketKbLink!]!
    linkedProblems: [TicketProblemLink!]!
  }

  type TicketEdge {
    node: Ticket!
  }

  type TicketConnection {
    edges: [TicketEdge!]!
    totalCount: Int!
    page: Int!
    pageSize: Int!
  }

  # ─── Inputs ───────────────────────────────────────────────────────────────

  input CreateTicketInput {
    title: String!
    description: String
    priority: TicketPriorityEnum
    categoryId: ID
    attachments: [AttachmentInput!]
    """When set, links ticket to a prior escalated virtual agent session (WO #42)."""
    virtualAgentSessionId: ID
  }

  input TicketFilterInput {
    status: TicketStatusEnum
    priority: TicketPriorityEnum
    categoryId: ID
    assignedTo: ID
    """When true (admin only), return only tickets with no assignee."""
    unassignedOnly: Boolean
    """Desk roles: tickets flagged for manual triage after low-confidence classification."""
    needsManualTriage: Boolean
    submitterRef: ID
    search: String
  }

  input TicketSortInput {
    field: String
    direction: SortDirection
  }

  input CreateCategoryInput {
    name: String!
  }

  # ─── Queries ──────────────────────────────────────────────────────────────

  type Query {
    _empty: String
    ticket(id: ID!): Ticket
    tickets(
      filter: TicketFilterInput
      sort: TicketSortInput
      page: Int
      pageSize: Int
    ): TicketConnection!
    ticketCategories: [TicketCategory!]!
    ticketAuditLog(ticketId: ID!): [AuditEntry!]!
    auditLog(entityType: String!, entityId: ID!, page: PaginationInput): AuditEntryPage!
    ticketAttachments(ticketId: ID!): [TicketAttachment!]!
    agentWorkload: [WorkloadSummary!]!
    ticketComments(ticketId: ID!): [TicketComment!]!
    """
    Few-shot similarity + LLM category suggestion (WO #37). Agents/admins only. Null when AI unavailable or malformed model output — non-fatal per ADR-003.
    """
    suggestTicketCategory(title: String!, description: String): CategorySuggestion
    """
    Compact thread digest for handoff (WO #37). Agents/admins only. Null on LLM failure — non-fatal.
    """
    summarizeTicket(ticketId: ID!): String

    kbSearch(query: String!, filters: KBSearchFilters, page: PaginationInput): KBSearchResultPage!
    kbAdminMetrics(period: String!): KBAdminMetricsPayload!

    kbArticle(id: ID!): KBArticle
    kbArticleVersions(id: ID!): [KBArticleVersion!]!
    """
    KB-grounded RAG answer (WO #38). All authenticated roles. Always returns an answer;
    sourceArticles empty when no relevant published content or AI unavailable.
    """
    virtualAgent(query: String!): VirtualAgentResponse!
    """Admin: virtual agent session metrics (WO #42)."""
    virtualAgentSessions(
      period: ReportPeriod!
      startDate: String
      endDate: String
      filter: VirtualAgentSessionFilterInput
    ): VirtualAgentSessionReport!

    closureConfig: ClosureConfig!
    holidays: [Holiday!]!
    slaConfig: SLAPolicyConfig!

    users(filter: UserFilterInput, sort: UserSortInput, page: PaginationInput): UserPage!
    user(id: ID!): User
    systemConfig: SystemConfig!

    changeRequest(id: ID!): ChangeRequest
    changeRequests(filter: ChangeFilterInput, sort: ChangeSortInput, page: PaginationInput): ChangeRequestPage!
    changeTemplates: [ChangeTemplate!]!
    changeTemplatePrefill(templateId: ID!): ChangeRequestPrefill!
    changeApproverConfig: ChangeApproverConfig!

    problemRecord(id: ID!): ProblemRecord
    problemRecords(filter: ProblemFilterInput, search: String, page: PaginationInput): ProblemRecordPage!

    dashboard(period: ReportPeriod!): DashboardMetrics!
    ticketVolumeReport(filters: ReportFilterInput!): TicketVolumeReport!
    slaPerformanceReport(filters: ReportFilterInput!): SLAPerformanceReport!
    agentPerformanceReport(filters: ReportFilterInput!): AgentPerformanceReport!
    qualityReport(filters: ReportFilterInput!): QualityReport!
    kbUsageReport(filters: ReportFilterInput!): KBUsageReport!

    notifications(filter: NotificationFilterInput, page: PaginationInput): NotificationPage!

    assets(filter: AssetFilterInput, sort: AssetSortInput, page: PaginationInput): AssetPage!
    asset(id: ID!): Asset
    assetCategories: [AssetCategory!]!
    departments: [Department!]!

    """Admin: category → agent/team routing rules (WO #40)."""
    routingRules: [RoutingRule!]!

    """Admin: scripted virtual agent flows (WO #42)."""
    conversationFlows: [ConversationFlow!]!
    virtualAgentSession(id: ID!): VirtualAgentSession
  }

  # ─── Mutations ────────────────────────────────────────────────────────────

  type Mutation {
    createTicket(input: CreateTicketInput!): Ticket!
    updateTicketStatus(
      id: ID!
      status: TicketStatusEnum!
      resolutionSummary: String
    ): Ticket!
    updateTicketPriority(id: ID!, priority: TicketPriorityEnum!): Ticket!
    """Agent/admin: update title/description; refreshes search embedding blob when successful."""
    updateTicketDetails(id: ID!, title: String, description: String): Ticket!
    updateTicketCategory(id: ID!, categoryId: ID): Ticket!
    """Apply a human correction over an AI suggestion or routing decision; records ai_action_overridden in the audit trail."""
    overrideTicketAiAction(input: OverrideTicketAiInput!): Ticket!
    reopenTicket(id: ID!): Ticket!

    createTicketCategory(input: CreateCategoryInput!): TicketCategory!
    renameTicketCategory(id: ID!, name: String!): TicketCategory!
    deactivateTicketCategory(id: ID!): TicketCategory!

    recordDeflection(articleId: ID!, queryText: String): DeflectionEvent!

    assignTicket(ticketId: ID!, agentId: ID!): Ticket!
    selfAssignTicket(ticketId: ID!): Ticket!

    addComment(input: AddCommentInput!): TicketComment!
    resolveTicket(ticketId: ID!, resolutionSummary: String!): Ticket!
    confirmResolution(ticketId: ID!): Ticket!
    closeTicket(ticketId: ID!): Ticket!

    submitCSATResponse(token: String!, rating: Int!, comment: String): CSATResponse!
    updateCSATConfig(enabled: Boolean!): ClosureConfig!
    updateClosureConfig(autoCloseBusinessDays: Int!): ClosureConfig!
    addHoliday(date: String!, label: String!): Holiday!
    removeHoliday(id: ID!): Boolean!

    updateSLAConfig(input: SLAPolicyConfigInput!): SLAPolicyConfig!

    createKbArticle(input: CreateKbArticleInput!): KBArticle!
    updateKbArticle(id: ID!, input: UpdateKbArticleInput!): KBArticle!
    submitKbArticleForReview(id: ID!, reviewerId: ID): KBArticle!
    rejectKbArticle(id: ID!, comment: String!): KBArticle!
    """Admin: publish Draft or PendingReview bypassing reviewer queue."""
    publishKbArticle(id: ID!): KBArticle!
    retireKbArticle(id: ID!): KBArticle!
    archiveKbArticle(id: ID!): KBArticle!
    restoreKbArticleVersion(id: ID!, versionNumber: Int!): KBArticle!

    kbArticleFeedback(articleId: ID!, rating: KBFeedbackRating!): KBFeedbackUpsertPayload!
    linkKbArticleToTicket(ticketId: ID!, articleId: ID!): Boolean!
    unlinkKbArticleFromTicket(ticketId: ID!, articleId: ID!): Boolean!
    setKbFeedbackFlagThreshold(threshold: Int!): Int!

    createUser(input: CreateUserInput!): User!
    updateUser(id: ID!, input: UpdateUserInput!): User!
    deactivateUser(id: ID!): User!
    reactivateUser(id: ID!): User!
    forcePasswordReset(id: ID!): User!
    unlockUser(id: ID!): User!
    updateMyProfile(input: UpdateMyProfileInput!): User!
    updateSystemConfig(input: UpdateSystemConfigInput!): SystemConfig!

    requestPasswordReset(email: String!): Boolean!
    resetPassword(token: String!, newPassword: String!): Boolean!

    createChangeRequest(input: CreateChangeRequestInput!): ChangeRequest!
    updateChangeRequest(id: ID!, input: UpdateChangeRequestInput!): ChangeRequest!
    submitChangeRequest(id: ID!): ChangeRequest!
    approveChangeRequest(id: ID!): ChangeRequest!
    rejectChangeRequest(id: ID!, reason: String!): ChangeRequest!
    beginImplementation(id: ID!): ChangeRequest!
    closeChangeRequest(id: ID!, outcomeNotes: String!): ChangeRequest!
    linkAssetToChangeRecord(changeId: ID!, assetId: ID!): ChangeRequest!
    unlinkAssetFromChangeRecord(changeId: ID!, assetId: ID!): ChangeRequest!

    createChangeTemplate(input: CreateChangeTemplateInput!): ChangeTemplate!
    updateChangeTemplate(id: ID!, input: UpdateChangeTemplateInput!): ChangeTemplate!
    setNormalChangeApprovers(userIds: [ID!]!, approvalThreshold: Int!): ChangeApproverGroup!
    setEmergencyChangeApprovers(userIds: [ID!]!): ChangeApproverGroup!

    createProblemRecord(input: CreateProblemRecordInput!): ProblemRecord!
    updateProblemRecord(id: ID!, input: UpdateProblemRecordInput!): ProblemRecord!
    transitionProblemStatus(
      id: ID!
      status: ProblemStatus!
      rootCause: String
      resolutionDescription: String
    ): ProblemRecord!
    reopenProblem(id: ID!): ProblemRecord!
    assignProblemOwner(id: ID!, agentId: ID!): ProblemRecord!
    linkTicketToProblem(problemId: ID!, ticketId: ID!): ProblemRecord!
    unlinkTicketFromProblem(problemId: ID!, ticketId: ID!): ProblemRecord!

    markNotificationRead(id: ID!): Notification!
    markAllNotificationsRead: Boolean!

    createAsset(input: CreateAssetInput!): AssetMutationPayload!
    updateAsset(id: ID!, input: UpdateAssetInput!): AssetMutationPayload!
    deleteAsset(id: ID!): AssetMutationPayload!
    assignAsset(assetId: ID!, userId: ID, departmentId: ID): AssetMutationPayload!
    unassignAsset(assetId: ID!): AssetMutationPayload!
    linkAssetToTicket(assetId: ID!, ticketId: ID!): Asset!
    unlinkAssetFromTicket(assetId: ID!, ticketId: ID!): Boolean!
    createAssetCategory(name: String!): AssetCategory!
    updateAssetCategory(id: ID!, name: String!): AssetCategory!
    deleteAssetCategory(id: ID!): Boolean!
    createDepartment(name: String!): Department!
    updateDepartment(id: ID!, name: String!): Department!

    createRoutingRule(input: CreateRoutingRuleInput!): RoutingRule!
    updateRoutingRule(id: ID!, input: UpdateRoutingRuleInput!): RoutingRule!
    deleteRoutingRule(id: ID!): Boolean!
    enableRoutingRule(id: ID!): RoutingRule!
    disableRoutingRule(id: ID!): RoutingRule!

    createConversationFlow(input: CreateConversationFlowInput!): ConversationFlow!
    updateConversationFlow(id: ID!, input: UpdateConversationFlowInput!): ConversationFlow!
    deleteConversationFlow(id: ID!): Boolean!
    enableConversationFlow(id: ID!): ConversationFlow!
    disableConversationFlow(id: ID!): ConversationFlow!

    startVirtualAgentSession: VirtualAgentSession!
    virtualAgentMessage(sessionId: ID!, text: String!): VirtualAgentMessagePayload!
    markVirtualAgentSelfResolved(sessionId: ID!, articleId: ID!): VirtualAgentSession!
    prepareVirtualAgentEscalation(sessionId: ID!): VirtualAgentEscalationPayload!
    abandonVirtualAgentSession(sessionId: ID!): VirtualAgentSession!
  }
`;



export const resolvers = {
  Query: {
    ...ticketResolvers.Query,
    ...kbResolvers.Query,
    ...userResolvers.Query,
    ...changeResolvers.Query,
    ...problemResolvers.Query,
    ...reportingResolvers.Query,
    ...notificationResolvers.Query,
    ...assetResolvers.Query,
    ...routingResolvers.Query,
    ...virtualAgentResolvers.Query,
  },
  Mutation: {
    ...ticketResolvers.Mutation,
    ...kbResolvers.Mutation,
    ...userResolvers.Mutation,
    ...changeResolvers.Mutation,
    ...problemResolvers.Mutation,
    ...notificationResolvers.Mutation,
    ...assetResolvers.Mutation,
    ...routingResolvers.Mutation,
    ...virtualAgentResolvers.Mutation,
  },
  VirtualAgentEscalationPayload: virtualAgentResolvers.VirtualAgentEscalationPayload,
  Notification: notificationResolvers.Notification,
  AssetMutationPayload: assetResolvers.AssetMutationPayload,
  Ticket: ticketResolvers.Ticket,
  KBArticle: kbResolvers.KBArticle,
};
