import Sequelize from 'sequelize'
import DB from '../Config/DBContact.mjs'
import {dbSyncOptions, shouldSyncDb} from '../Config/runtime.mjs'

// import models
import personModel       from './Person.mjs';
import userModel         from './User.mjs';
import clubModel         from './Club.mjs';
import teamModel         from './Team.mjs';
import membersModel             from './Members.mjs';
import playersModel             from './Players.mjs';
import technicalApparatusModel  from './TechnicalApparatus.mjs';
import clubManagementModel  from './ClubManagement.mjs';
import transferModel         from './Transfer.mjs';
import requestModel         from './Request.mjs';
import assemblyModel         from './Assembly.mjs';
import messageModel         from './Message.mjs';
import attachmentModel         from './Attachment.mjs';
import commentModel         from './Comment.mjs';
import expenseModel         from './Expense.mjs';
import meetingModel         from './Meeting.mjs';
import blogModel         from './Blog.mjs';
import attachmentBlogModel         from './AttachmentBlog.mjs';
import formModel         from './Form.mjs';
import permissionModel         from './Permission.mjs';
import stadiumModel         from './Stadium.mjs';
import reservationsModel         from './Reservations.mjs';
import leagueModel         from './League.mjs';
import participatingTeamsModel         from './ParticipatingTeams.mjs';
import matchModel         from './Match.mjs';
import matchCardModel         from './MatchCard.mjs';
import participatingPlayersModel         from './ParticipatingPlayers.mjs';
import participatingPlayersMatchModel    from './ParticipatingPlayersMatch.mjs';
import participatingTechnicalStaffModel         from './ParticipatingTechnicalStaff.mjs';
import attachmentPersonModel         from './AttachmentPerson.mjs';
import scorerMatchModel         from './ScorerMatch.mjs';
import arbitres                 from './Arbitres.mjs';
import authTrace        from "./AuthTrace.mjs";
import senctions        from"./Sanctions.mjs";
import actionLogs        from"./ActionLogs.mjs";
import notification     from"./Notification.mjs";
import playerExternal from "./PlayerExternal.mjs"
import { installAgeClassHooks } from "./ageClassHooks.mjs";
import penalty from './Penalty.mjs'
import eventModel from './Event.mjs';
import committeeModel from './Committee.mjs';
import committeeMemberModel from './CommitteeMember.mjs';
import memberPaymentModel from './MemberPayment.mjs';
import deviceTokenModel from './DeviceToken.mjs';
import aiSettingModel from './AiSetting.mjs';
import academyModel from './Academy.mjs';
import playerReleaseModel from './PlayerRelease.mjs';
import clubFeeModel from './ClubFee.mjs';
import requestPaymentModel from './RequestPayment.mjs';
import requestFlowModel from './RequestFlow.mjs';
import requestFlowEventModel from './RequestFlowEvent.mjs';
// نظام المراسلات (العميل، 2026-12-08): إيصالات المستقبِلين وعدّاد أرقام المعاملات.
import messageReceiptModel from './MessageReceipt.mjs';
import messageCounterModel from './MessageCounter.mjs';
import academyProgramModel from './AcademyProgram.mjs';
import academyNewsModel from './AcademyNews.mjs';
import academyRegistrationModel from './AcademyRegistration.mjs';
import storeModel from './Store.mjs';
import productModel from './Product.mjs';
import orderModel from './Order.mjs';
import orderItemModel from './OrderItem.mjs';
// التوقيع والختم الرسمي للمراسلات (العميل، 2026-12-08).
import signatureAssetModel from './SignatureAsset.mjs';
import signatureGrantModel from './SignatureGrant.mjs';
import signaturePinModel from './SignaturePin.mjs';
import messageSignatureModel from './MessageSignature.mjs';
import signatureAuditLogModel from './SignatureAuditLog.mjs';
import teamCertificateModel from './TeamCertificate.mjs';
// الدفع الإلكتروني (2026-12-21): حساب البوابة، ومحاولات الدفع، وسجلّ ما وصل منها.
import paymentGatewayAccountModel from './PaymentGatewayAccount.mjs';
import paymentSettingModel from './PaymentSetting.mjs';
import paymentTransactionModel from './PaymentTransaction.mjs';
import paymentGatewayEventModel from './PaymentGatewayEvent.mjs';
import teamCollectionModel from './TeamCollection.mjs';
import teamCollectionPayerModel from './TeamCollectionPayer.mjs';
// تحويلات المنصة إلى الأندية مما تحصّل لها إلكترونياً (2026-12-25).
import clubPayoutModel from './ClubPayout.mjs';
// سجلّ استيراد ملفات Excel وما كتبه كل استيراد (2026-12-30).
import sheetImportModel from './SheetImport.mjs';
import sheetImportEntryModel from './SheetImportEntry.mjs';
import documentSignatureModel from './DocumentSignature.mjs';
// اللوائح والأنظمة (العميل، 2026-12-24).
import clubRegulationModel from './ClubRegulation.mjs';
import clubRegulationVersionModel from './ClubRegulationVersion.mjs';
// الاستمارات الإلكترونية الموقّعة (العميل، 2026-12-20).
import eFormModel from './EForm.mjs';
import meetingTypeModel from './MeetingType.mjs';
import meetingParticipantModel from './MeetingParticipant.mjs';
import meetingAgendaItemModel from './MeetingAgendaItem.mjs';
import meetingFileModel from './MeetingFile.mjs';
import meetingAuditLogModel from './MeetingAuditLog.mjs';
import meetingMinutesModel from './MeetingMinutes.mjs';
import meetingMinutesVersionModel from './MeetingMinutesVersion.mjs';
import meetingMinutesSignatureModel from './MeetingMinutesSignature.mjs';
import meetingMinutesNoteModel from './MeetingMinutesNote.mjs';
import meetingMinutesSubmissionModel from './MeetingMinutesSubmission.mjs';
import meetingTypeSettingModel from './MeetingTypeSetting.mjs';
import meetingDecisionModel from './MeetingDecision.mjs';
import meetingDecisionUpdateModel from './MeetingDecisionUpdate.mjs';



// Definition models and set database config and orm sequelize
const Person     =     personModel(DB, Sequelize);
const User       =     userModel(DB, Sequelize);
const Club       =     clubModel(DB, Sequelize);
const Team       =     teamModel(DB, Sequelize);
const Members       =       membersModel(DB, Sequelize);
const Players       =       playersModel(DB, Sequelize);
const TechnicalApparatus =  technicalApparatusModel(DB, Sequelize);
const ClubManagement =  clubManagementModel(DB, Sequelize);
const Transfer =  transferModel(DB, Sequelize);
const Request =  requestModel(DB, Sequelize);
const Assembly =  assemblyModel(DB, Sequelize);
const Message =  messageModel(DB, Sequelize);
const Attachment =  attachmentModel(DB, Sequelize);
const Comment =  commentModel(DB, Sequelize);
const Expense =  expenseModel(DB, Sequelize);
const Meeting =  meetingModel(DB, Sequelize);
const Blog =  blogModel(DB, Sequelize);
const AttachmentBlog =  attachmentBlogModel(DB, Sequelize);
const Form =  formModel(DB, Sequelize);
const Permission =  permissionModel(DB, Sequelize);
const Stadium =  stadiumModel(DB, Sequelize);
const Reservations =  reservationsModel(DB, Sequelize);
const League =  leagueModel(DB, Sequelize);
const ParticipatingTeams =  participatingTeamsModel(DB, Sequelize);
const Match = matchModel(DB, Sequelize);
const MatchCard = matchCardModel(DB, Sequelize);
const ParticipatingPlayers = participatingPlayersModel(DB, Sequelize);

const ParticipatingTechnicalStaff = participatingTechnicalStaffModel(DB, Sequelize);
const AttachmentPerson = attachmentPersonModel(DB, Sequelize);
const ScorerMatch = scorerMatchModel(DB, Sequelize);

const ParticipatingPlayersMatch = participatingPlayersMatchModel(DB, Sequelize);

const Arbitres = arbitres(DB, Sequelize);

const AuthTrace = authTrace(DB, Sequelize);

const Sanction = senctions(DB,Sequelize)
const ActionLog =actionLogs(DB,Sequelize)
const Notification = notification(DB,Sequelize)
const PlayerExternal = playerExternal(DB,Sequelize)

const Penalty = penalty(DB,Sequelize)
const Event = eventModel(DB, Sequelize);
const Committee = committeeModel(DB, Sequelize);
const CommitteeMember = committeeMemberModel(DB, Sequelize);
const MemberPayment = memberPaymentModel(DB, Sequelize);
const DeviceToken = deviceTokenModel(DB, Sequelize);
const AiSetting = aiSettingModel(DB, Sequelize);
const Academy = academyModel(DB, Sequelize);
const PlayerRelease = playerReleaseModel(DB, Sequelize);
const ClubFee = clubFeeModel(DB, Sequelize);
const RequestPayment = requestPaymentModel(DB, Sequelize);
const RequestFlow = requestFlowModel(DB, Sequelize);
const RequestFlowEvent = requestFlowEventModel(DB, Sequelize);
const MessageReceipt = messageReceiptModel(DB, Sequelize);
const MessageCounter = messageCounterModel(DB, Sequelize);
const AcademyProgram = academyProgramModel(DB, Sequelize);
const AcademyNews = academyNewsModel(DB, Sequelize);
const AcademyRegistration = academyRegistrationModel(DB, Sequelize);
const Store = storeModel(DB, Sequelize);
const Product = productModel(DB, Sequelize);
const Order = orderModel(DB, Sequelize);
const OrderItem = orderItemModel(DB, Sequelize);
const SignatureAsset = signatureAssetModel(DB, Sequelize);
const SignatureGrant = signatureGrantModel(DB, Sequelize);
const SignaturePin = signaturePinModel(DB, Sequelize);
const MessageSignature = messageSignatureModel(DB, Sequelize);
const SignatureAuditLog = signatureAuditLogModel(DB, Sequelize);
const TeamCertificate = teamCertificateModel(DB, Sequelize);
const PaymentGatewayAccount = paymentGatewayAccountModel(DB, Sequelize);
const PaymentSetting = paymentSettingModel(DB, Sequelize);
const PaymentTransaction = paymentTransactionModel(DB, Sequelize);
const PaymentGatewayEvent = paymentGatewayEventModel(DB, Sequelize);
// تحصيلات الفريق (2026-12-27) — بلا علاقات: تُقرأ بمعرّفاتها.
const TeamCollection = teamCollectionModel(DB, Sequelize);
const TeamCollectionPayer = teamCollectionPayerModel(DB, Sequelize);
const ClubPayout = clubPayoutModel(DB, Sequelize);
const SheetImport = sheetImportModel(DB, Sequelize);
const SheetImportEntry = sheetImportEntryModel(DB, Sequelize);
const DocumentSignature = documentSignatureModel(DB, Sequelize);
const ClubRegulation = clubRegulationModel(DB, Sequelize);
const ClubRegulationVersion = clubRegulationVersionModel(DB, Sequelize);
const EForm = eFormModel(DB, Sequelize);
const MeetingType = meetingTypeModel(DB, Sequelize);
const MeetingParticipant = meetingParticipantModel(DB, Sequelize);
const MeetingAgendaItem = meetingAgendaItemModel(DB, Sequelize);
const MeetingFile = meetingFileModel(DB, Sequelize);
const MeetingAuditLog = meetingAuditLogModel(DB, Sequelize);
const MeetingMinutes = meetingMinutesModel(DB, Sequelize);
const MeetingMinutesVersion = meetingMinutesVersionModel(DB, Sequelize);
const MeetingMinutesSignature = meetingMinutesSignatureModel(DB, Sequelize);
const MeetingMinutesNote = meetingMinutesNoteModel(DB, Sequelize);
const MeetingMinutesSubmission = meetingMinutesSubmissionModel(DB, Sequelize);
const MeetingTypeSetting = meetingTypeSettingModel(DB, Sequelize);
const MeetingDecision = meetingDecisionModel(DB, Sequelize);
const MeetingDecisionUpdate = meetingDecisionUpdateModel(DB, Sequelize);




// Relationships between tables


// Person 1 * User
Person.hasOne(User, { foreignKey: { name: 'id_person' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
User.belongsTo(Person, { foreignKey: { name: 'id_person' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Person 1 * Members
Person.hasOne(Members, { foreignKey: { name: 'id_person' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Members.belongsTo(Person, { foreignKey: { name: 'id_person' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Person 1 * Players
Person.hasOne(Players, { foreignKey: { name: 'id_person' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Players.belongsTo(Person, { foreignKey: { name: 'id_person' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Person 1 * TechnicalApparatus
Person.hasOne(TechnicalApparatus, { foreignKey: { name: 'id_person' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
TechnicalApparatus.belongsTo(Person, { foreignKey: { name: 'id_person' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Person 1 * TechnicalApparatus
Person.hasOne(ClubManagement, { foreignKey: { name: 'id_person' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ClubManagement.belongsTo(Person, { foreignKey: { name: 'id_person' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Team
Club.hasOne(Team, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Team.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * Stadium
Team.hasOne(Stadium, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Stadium.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// A stadium can also be owned by a dedicated stadium-owner account (role 6).
// Nullable: legacy team-linked stadiums have no owner. One owner may hold many.
User.hasMany(Stadium, { foreignKey: { name: 'id_user' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })
Stadium.belongsTo(User, { foreignKey: { name: 'id_user' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })

// Stadium 1 * Reservations
Stadium.hasOne(Reservations, { foreignKey: { name: 'id_stadium' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Reservations.belongsTo(Stadium, { foreignKey: { name: 'id_stadium' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// ── Stores module ─────────────────────────────────────────────────────────
// A store is owned by a dedicated store-owner account (role 8). Nullable so an
// unassigned store can exist; one owner may hold many stores.
User.hasMany(Store, { foreignKey: { name: 'id_user' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })
Store.belongsTo(User, { foreignKey: { name: 'id_user' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })

// Store 1 * Product
Store.hasMany(Product, { foreignKey: { name: 'id_store' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Product.belongsTo(Store, { foreignKey: { name: 'id_store' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// Store 1 * Order
Store.hasMany(Order, { foreignKey: { name: 'id_store' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Order.belongsTo(Store, { foreignKey: { name: 'id_store' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// Order 1 * OrderItem
Order.hasMany(OrderItem, { foreignKey: { name: 'id_order' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
OrderItem.belongsTo(Order, { foreignKey: { name: 'id_order' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// Product 1 * OrderItem (nullable snapshot link: keep the line if product is removed)
Product.hasMany(OrderItem, { foreignKey: { name: 'id_product' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })
OrderItem.belongsTo(Product, { foreignKey: { name: 'id_product' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })
// ──────────────────────────────────────────────────────────────────────────

// Team 1 * Members
Team.hasOne(Members, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Members.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * Players
Team.hasOne(Players, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Players.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * TechnicalApparatus
Team.hasOne(TechnicalApparatus, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
TechnicalApparatus.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * TechnicalApparatus
Club.hasOne(ClubManagement, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ClubManagement.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * Transfer (from)
Team.hasOne(Transfer, { foreignKey: { name: 'id_team_from' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Transfer.belongsTo(Team, { foreignKey: { name: 'id_team_from' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * Transfer (to)
Team.hasOne(Transfer, { foreignKey: { name: 'id_team_to' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Transfer.belongsTo(Team, { foreignKey: { name: 'id_team_to' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Transfer (to)
Club.hasOne(Transfer, { foreignKey: { name: 'id_club_to' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Transfer.belongsTo(Club, { foreignKey: { name: 'id_club_to' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Transfer (from) — the player's own club, first approver in the chain.
Club.hasOne(Transfer, { as: 'clubFromTransfers', foreignKey: { name: 'id_club_from' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Transfer.belongsTo(Club, { as: 'clubFrom', foreignKey: { name: 'id_club_from' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Players 1 * Transfer
Players.hasOne(Transfer, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Transfer.belongsTo(Players, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// TechnicalApparatus 1 * Transfer — a transfer/loan can move a technical-staff
// member between teams, exactly like a player (id_technical_apparatus set instead
// of id_player).
TechnicalApparatus.hasOne(Transfer, { foreignKey: { name: 'id_technical_apparatus' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Transfer.belongsTo(TechnicalApparatus, { foreignKey: { name: 'id_technical_apparatus' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Players 1 * Request
Players.hasOne(Request, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Request.belongsTo(Players, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Request 1 * Attachment (same attachments table, keyed by id_request)
Request.hasMany(Attachment, { foreignKey: { name: 'id_request' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Attachment.belongsTo(Request, { foreignKey: { name: 'id_request' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Assembly
Club.hasOne(Assembly, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Assembly.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });
// النادي الذي انتقل إليه العضو السابق — للعرض وحده، بلا قيدٍ في القاعدة.
Assembly.belongsTo(Club, { as: 'leftToClub', foreignKey: { name: 'left_to_club' }, constraints: false });

// Team 1 * Assembly
Team.hasOne(Assembly, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Assembly.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Message
Club.hasOne(Message, { foreignKey: { name: 'id_club_sender' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Message.belongsTo(Club, { foreignKey: { name: 'id_club_sender' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Message
Club.hasOne(Message, { foreignKey: { name: 'id_club_receiver' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Message.belongsTo(Club, { foreignKey: { name: 'id_club_receiver' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * Message
Team.hasOne(Message, { foreignKey: { name: 'id_team_sender' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Message.belongsTo(Team, { foreignKey: { name: 'id_team_sender' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Message
Team.hasOne(Message, { foreignKey: { name: 'id_team_receiver' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Message.belongsTo(Team, { foreignKey: { name: 'id_team_receiver' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Message 1 * Attachment
Message.hasOne(Attachment, { foreignKey: { name: 'id_message' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Attachment.belongsTo(Message, { foreignKey: { name: 'id_message' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Comment 1 * Attachment — مستندات التعليق (اجتماع 2026-11-16)
Comment.hasMany(Attachment, { foreignKey: { name: 'id_comment' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Attachment.belongsTo(Comment, { foreignKey: { name: 'id_comment' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Assembly 1 * Attachment — مرفقات «تسجيل عضو جديد» الأخرى (العميل، 2026-11-19)
Assembly.hasMany(Attachment, { foreignKey: { name: 'id_assembly' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Attachment.belongsTo(Assembly, { foreignKey: { name: 'id_assembly' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Message 1 * MessageReceipt — لكل مستقبِلٍ إيصاله: قراءته وحالة المعاملة عنده (2026-12-08).
Message.hasMany(MessageReceipt, { as: 'receipts', foreignKey: { name: 'id_message' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
MessageReceipt.belongsTo(Message, { foreignKey: { name: 'id_message' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// Message 1 * Comment
Message.hasOne(Comment, { foreignKey: { name: 'id_message' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Comment.belongsTo(Message, { foreignKey: { name: 'id_message' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Message 1 * Comment
Team.hasOne(Comment, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Comment.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Message 1 * Comment
Club.hasOne(Comment, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Comment.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Expense
Club.hasOne(Expense, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Expense.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * Expense
Team.hasOne(Expense, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Expense.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Meeting
Club.hasOne(Meeting, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Meeting.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * Meeting
Team.hasOne(Meeting, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Meeting.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Meeting 1 * Attachment
Meeting.hasOne(Attachment, { foreignKey: { name: 'id_meeting' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Attachment.belongsTo(Meeting, { foreignKey: { name: 'id_meeting' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Blog
Club.hasOne(Blog, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Blog.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * Blog
Team.hasOne(Blog, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Blog.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Blog 1 * AttachmentBlog
Blog.hasOne(AttachmentBlog, { foreignKey: { name: 'id_blog' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
AttachmentBlog.belongsTo(Blog, { foreignKey: { name: 'id_blog' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * Form
Club.hasOne(Form, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Form.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * ClubRegulation 1 * ClubRegulationVersion — اللائحة ونسخ ملفها.
Club.hasMany(ClubRegulation, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ClubRegulation.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' });
ClubRegulation.hasMany(ClubRegulationVersion, { as: 'versions', foreignKey: { name: 'id_regulation' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ClubRegulationVersion.belongsTo(ClubRegulation, { as: 'regulation', foreignKey: { name: 'id_regulation' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' });

// User 1 * Permission
User.hasOne(Permission, { foreignKey: { name: 'id_user' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Permission.belongsTo(User, { foreignKey: { name: 'id_user' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Club 1 * League
Club.hasOne(League, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
League.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// User 1 * League (league admin login — role "4")
User.hasOne(League, { foreignKey: { name: 'id_user', allowNull: true }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })
League.belongsTo(User, { foreignKey: { name: 'id_user', allowNull: true }, onDelete: 'SET NULL', onUpdate: 'CASCADE' });

// User 1 * Match (match official login — role "5")
Match.belongsTo(User, { as: 'user', foreignKey: { name: 'id_user', allowNull: true }, onDelete: 'SET NULL', onUpdate: 'CASCADE' });

// League 1 * ParticipatingTeams
League.hasOne(ParticipatingTeams, { foreignKey: { name: 'id_league' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ParticipatingTeams.belongsTo(League, { foreignKey: { name: 'id_league' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * ParticipatingTeams
Team.hasOne(ParticipatingTeams, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ParticipatingTeams.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// League 1 * Match
League.hasOne(Match, { foreignKey: { name: 'id_league' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Match.belongsTo(League, { foreignKey: { name: 'id_league' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// ParticipatingTeams 1 * Match
ParticipatingTeams.hasOne(Match, { foreignKey: { name: 'first_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Match.belongsTo(ParticipatingTeams, {  as: 'firstTeam', foreignKey: { name: 'first_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// ParticipatingTeams 1 * Match
ParticipatingTeams.hasOne(Match, { foreignKey: { name: 'second_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Match.belongsTo(ParticipatingTeams, {  as: 'secondTeam', foreignKey: { name: 'second_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });


// Match 1 * MatchCard
Match.hasOne(MatchCard, { foreignKey: { name: 'id_match' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
MatchCard.belongsTo(Match, { foreignKey: { name: 'id_match' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Match 1 * MatchCard
ParticipatingTeams.hasOne(MatchCard, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
MatchCard.belongsTo(ParticipatingTeams, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Player 1 * MatchCard
Players.hasOne(MatchCard, { foreignKey: { name: 'id_player' },  as: 'playerInfo', onDelete: 'CASCADE', onUpdate: 'CASCADE' })
MatchCard.belongsTo(Players, { foreignKey: { name: 'id_player' },  as: 'playerInfo', onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// ParticipatingTeams 1 * ParticipatingPlayers
ParticipatingTeams.hasOne(ParticipatingPlayers, { foreignKey: { name: 'id_participating_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ParticipatingPlayers.belongsTo(ParticipatingTeams, { foreignKey: { name: 'id_participating_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Players 1 * ParticipatingPlayers
Players.hasOne(ParticipatingPlayers, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ParticipatingPlayers.belongsTo(Players, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// ParticipatingTeams 1 * ParticipatingTechnicalStaff
ParticipatingTeams.hasOne(ParticipatingTechnicalStaff, { foreignKey: { name: 'id_participating_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ParticipatingTechnicalStaff.belongsTo(ParticipatingTeams, { foreignKey: { name: 'id_participating_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// TechnicalApparatus 1 * ParticipatingTechnicalStaff
TechnicalApparatus.hasOne(ParticipatingTechnicalStaff, { foreignKey: { name: 'id_technical_apparatus' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ParticipatingTechnicalStaff.belongsTo(TechnicalApparatus, { foreignKey: { name: 'id_technical_apparatus' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Players 1 * AttachmentPerson
Players.hasOne(AttachmentPerson, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
AttachmentPerson.belongsTo(Players, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// TechnicalApparatus 1 * AttachmentPerson (same table, keyed by id_technical_apparatus)
TechnicalApparatus.hasMany(AttachmentPerson, { foreignKey: { name: 'id_technical_apparatus' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
AttachmentPerson.belongsTo(TechnicalApparatus, { foreignKey: { name: 'id_technical_apparatus' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Match 1 * ScorerMatch
Match.hasOne(ScorerMatch, { foreignKey: { name: 'id_match' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ScorerMatch.belongsTo(Match, { foreignKey: { name: 'id_match' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// ParticipatingTeams 1 * ScorerMatch
ParticipatingTeams.hasOne(ScorerMatch, { foreignKey: { name: 'id_participating_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ScorerMatch.belongsTo(ParticipatingTeams, { foreignKey: { name: 'id_participating_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// ParticipatingPlayers 1 * ScorerMatch
ParticipatingPlayers.hasOne(ScorerMatch, { foreignKey: { name: 'id_participating_player' }, onUpdate: 'CASCADE' })
ScorerMatch.belongsTo(ParticipatingPlayers, { foreignKey: { name: 'id_participating_player' }, onUpdate: 'CASCADE'  });


// Players 1 * ScorerMatch
//Players.hasOne(ScorerMatch, { foreignKey: { name: 'id_Player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
//ScorerMatch.belongsTo(Players, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// ParticipatingPlayers 1 * ParticipatingPlayersMatch
ParticipatingPlayers.hasOne(ParticipatingPlayersMatch, { foreignKey: { name: 'id_participating_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ParticipatingPlayersMatch.belongsTo(ParticipatingPlayers, { foreignKey: { name: 'id_participating_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });


// Match 1 * ParticipatingPlayersMatch
Match.hasOne(ParticipatingPlayersMatch, {foreignKey: { name: 'id_match' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
ParticipatingPlayersMatch.belongsTo(Match, {foreignKey: { name: 'id_match' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});


// Match 1 * Arbitres
Match.hasOne(Arbitres, {foreignKey: { name: 'id_match' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
Arbitres.belongsTo(Match, {foreignKey: { name: 'id_match' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});

// User 1 * AuthTrace
AuthTrace.belongsTo(User, {foreignKey: { name: 'id_user',allowNull: false },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
User.hasMany(AuthTrace, {foreignKey: { name: 'id_user',allowNull: false },onDelete: 'CASCADE',onUpdate: 'CASCADE'});


// Player 1 * Sanction
Players.hasOne(Sanction, {foreignKey: { name: 'id_player' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
Sanction.belongsTo(Players, {foreignKey: { name: 'id_player' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});

// User 1 * ActionLog
User.hasOne(ActionLog, {foreignKey: { name: 'id_user' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
ActionLog.belongsTo(User, {foreignKey: { name: 'id_user' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});

// Team 1 * ActionLog
Team.hasOne(ActionLog, {foreignKey: { name: 'id_team' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
ActionLog.belongsTo(Team, {foreignKey: { name: 'id_team' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});

// Club 1 * ActionLog
Club.hasOne(ActionLog, {foreignKey: { name: 'id_club' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
ActionLog.belongsTo(Club, {foreignKey: { name: 'id_club' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});

// Players 1 * ActionLog
Players.hasOne(ActionLog, {foreignKey: { name: 'id_player' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
ActionLog.belongsTo(Players, {foreignKey: { name: 'id_player' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});



// Notification 1 * Team
Team.hasOne(Notification, {foreignKey: { name: 'id_team' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
Notification.belongsTo(Team, {foreignKey: { name: 'id_team' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});

// Notification 1 * Club
Club.hasOne(Notification, {foreignKey: { name: 'id_club' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
Notification.belongsTo(Club, {foreignKey: { name: 'id_club' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});

// Notification 1 * Players
Players.hasOne(Notification, {foreignKey: { name: 'id_Player' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
Notification.belongsTo(Players, {foreignKey: { name: 'id_Player' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});

// User-targeted notifications (e.g. a stadium owner getting a new-booking alert).
User.hasMany(Notification, {foreignKey: { name: 'id_user' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});
Notification.belongsTo(User, {foreignKey: { name: 'id_user' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});


// Players 1 * PlayerExternal
PlayerExternal.hasOne(ParticipatingPlayers, { foreignKey: { name: 'id_player_external' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ParticipatingPlayers.belongsTo(PlayerExternal, { foreignKey: { name: 'id_player_external' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Team 1 * Players
Team.hasOne(PlayerExternal, { foreignKey: { name: 'id_team_external' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
PlayerExternal.belongsTo(Team, { foreignKey: { name: 'id_team_external' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// League 1 * PlayerExternal
League.hasOne(PlayerExternal, { foreignKey: { name: 'id_league_external' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
PlayerExternal.belongsTo(League, { foreignKey: { name: 'id_league_external' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });
// Define the 1:1 relationship
Match.hasOne(Penalty, {foreignKey: { name: 'id_match' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});

Penalty.belongsTo(Match, {foreignKey: { name: 'id_match' },onDelete: 'CASCADE',onUpdate: 'CASCADE'});


// Team 1 * Event
Team.hasMany(Event, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Event.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE'  });

// Member/Player 1 * MemberPayment, Team 1 * MemberPayment
Members.hasMany(MemberPayment, { foreignKey: { name: 'id_member' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
MemberPayment.belongsTo(Members, { foreignKey: { name: 'id_member' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' });
Players.hasMany(MemberPayment, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
MemberPayment.belongsTo(Players, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' });
Team.hasMany(MemberPayment, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
MemberPayment.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' });

// نظام الاجتماعات (2026-12-11): المشاركون والبنود والمرفقات المحمية تخصّ اجتماعاً.
// بلا قيود مفاتيح في القاعدة (constraints: false) كجداول المراسلات: الترحيل وحده
// يُنشئ الجداول، ولا يُحذف اجتماعٌ حذفاً نهائياً (paranoid).
Meeting.hasMany(MeetingParticipant, { as: 'participants', foreignKey: 'id_meeting', constraints: false })
MeetingParticipant.belongsTo(Meeting, { foreignKey: 'id_meeting', constraints: false })
Meeting.hasMany(MeetingAgendaItem, { as: 'agendaItems', foreignKey: 'id_meeting', constraints: false })
MeetingAgendaItem.belongsTo(Meeting, { foreignKey: 'id_meeting', constraints: false })
Meeting.hasMany(MeetingFile, { as: 'files', foreignKey: 'id_meeting', constraints: false })
MeetingFile.belongsTo(Meeting, { foreignKey: 'id_meeting', constraints: false })
Meeting.belongsTo(MeetingType, { as: 'meetingType', foreignKey: 'id_meeting_type', constraints: false })

// Club 1 * Committee, Committee 1 * CommitteeMember
Club.hasMany(Committee, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
Committee.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' });
Committee.hasMany(CommitteeMember, { foreignKey: { name: 'id_committee' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
CommitteeMember.belongsTo(Committee, { foreignKey: { name: 'id_committee' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' });

// Academies — standalone units owned by an academy-owner account (role 7),
// mirroring the stadium-owner model. id_user nullable; one owner may hold many.
User.hasMany(Academy, { foreignKey: { name: 'id_user' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })
Academy.belongsTo(User, { foreignKey: { name: 'id_user' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })

// Academy 1 * AcademyProgram
Academy.hasMany(AcademyProgram, { foreignKey: { name: 'id_academy' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
AcademyProgram.belongsTo(Academy, { foreignKey: { name: 'id_academy' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// Academy 1 * AcademyNews
Academy.hasMany(AcademyNews, { foreignKey: { name: 'id_academy' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
AcademyNews.belongsTo(Academy, { foreignKey: { name: 'id_academy' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// Academy 1 * AcademyRegistration
Academy.hasMany(AcademyRegistration, { foreignKey: { name: 'id_academy' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
AcademyRegistration.belongsTo(Academy, { foreignKey: { name: 'id_academy' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// AcademyProgram 1 * AcademyRegistration (nullable — a registration may target
// the academy generally rather than one specific program).
AcademyProgram.hasMany(AcademyRegistration, { foreignKey: { name: 'id_program' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })
AcademyRegistration.belongsTo(AcademyProgram, { foreignKey: { name: 'id_program' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' })

if (shouldSyncDb) {
    DB.sync(dbSyncOptions)
        .then(() => {
            console.log('Database schema sync completed.');
        })
        .catch((error) => {
            console.error('Unable to sync database schema:', error);
        });
}


// A release belongs to the player, to the team he is leaving and to its club,
// so the record still reads correctly long after he has moved on.
Players.hasMany(PlayerRelease, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
PlayerRelease.belongsTo(Players, { foreignKey: { name: 'id_player' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

Team.hasMany(PlayerRelease, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
PlayerRelease.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

Club.hasMany(PlayerRelease, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
PlayerRelease.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// قائمة أسعار النادي، ودفعاته: كلتاهما تخصّ نادياً، والدفعة تخصّ فريقاً أيضاً.
Club.hasMany(ClubFee, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
ClubFee.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

Club.hasMany(RequestPayment, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
RequestPayment.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

Team.hasMany(RequestPayment, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
RequestPayment.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// مسار الطلب: يخصّ نادياً وفريقاً، وخطّ تتبّعه أحداثه.
Club.hasMany(RequestFlow, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
RequestFlow.belongsTo(Club, { foreignKey: { name: 'id_club' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

Team.hasMany(RequestFlow, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
RequestFlow.belongsTo(Team, { foreignKey: { name: 'id_team' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// حذف المسار يحذف خطّه — لا خط بلا طلب.
RequestFlow.hasMany(RequestFlowEvent, { as: 'events', foreignKey: { name: 'id_flow' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
RequestFlowEvent.belongsTo(RequestFlow, { as: 'flow', foreignKey: { name: 'id_flow' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' })

// الفئة العمرية من تاريخ الميلاد، في كل طريقٍ يكتب لاعباً أو تاريخ ميلاده.
installAgeClassHooks({ Players, Person })

export {
    User, Club, Team, Person, Members, Players, TechnicalApparatus, ClubManagement, Transfer, Request,Penalty,
    Assembly, Message, Attachment, Comment, Expense, Meeting, Blog, AttachmentBlog, Form, Permission,
    Stadium, Reservations, League, ParticipatingTeams, Match, MatchCard, ParticipatingPlayers,ParticipatingPlayersMatch,
    ParticipatingTechnicalStaff, AttachmentPerson, ScorerMatch,Arbitres,AuthTrace,Sanction,ActionLog,Notification,PlayerExternal, Event,
    Committee, CommitteeMember, MemberPayment, DeviceToken, AiSetting,
    Academy, AcademyProgram, AcademyNews, AcademyRegistration,
    Store, Product, Order, OrderItem,
    PlayerRelease, ClubFee, RequestPayment, RequestFlow, RequestFlowEvent,
    MessageReceipt, MessageCounter,
    SignatureAsset, SignatureGrant, SignaturePin, MessageSignature, SignatureAuditLog,
    TeamCertificate, DocumentSignature,
    ClubRegulation, ClubRegulationVersion, EForm,
    PaymentGatewayAccount, PaymentSetting, PaymentTransaction, PaymentGatewayEvent, TeamCollection, TeamCollectionPayer, ClubPayout, SheetImport, SheetImportEntry,
    MeetingType, MeetingParticipant, MeetingAgendaItem, MeetingFile, MeetingAuditLog,
    MeetingMinutes, MeetingMinutesVersion, MeetingMinutesSignature, MeetingMinutesNote, MeetingMinutesSubmission, MeetingTypeSetting,
    MeetingDecision, MeetingDecisionUpdate
}
