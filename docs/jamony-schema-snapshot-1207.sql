-- jamony 生产库结构快照(2026-12-07, pg_dump --schema-only, 零数据零用户信息)
-- 来源: 生产 123.57.33.130 / PostgreSQL 16.15 / 库 jamony · 47 表
-- 用途: ①本地开发环境建库(导入后跑 api/migrations 增量) ②补齐对账第③面缺环——
--       地基表(users/rooms/room_members 等)建表 DDL 历史上未入仓, 本快照为首个权威快照
-- 注意: 这是时点快照, 之后每次生产加表/加列须同步更新 migrations 并在重大节点重拍快照
--

--
-- PostgreSQL database dump
--

\restrict jQZ78RtgYJBCewD5FpMjliSXELVb6VSLVaR5PrjD2rjav1iWaockJVhkdb2F0zk

-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin_audit_log; Type: TABLE; Schema: public; Owner: jamony_admin
--

CREATE TABLE public.admin_audit_log (
    id bigint NOT NULL,
    admin_id integer,
    nickname text,
    action text NOT NULL,
    target text,
    ip inet,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.admin_audit_log OWNER TO jamony_admin;

--
-- Name: admin_audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: jamony_admin
--

CREATE SEQUENCE public.admin_audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.admin_audit_log_id_seq OWNER TO jamony_admin;

--
-- Name: admin_audit_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: jamony_admin
--

ALTER SEQUENCE public.admin_audit_log_id_seq OWNED BY public.admin_audit_log.id;


--
-- Name: admin_recovery_codes; Type: TABLE; Schema: public; Owner: jamony_admin
--

CREATE TABLE public.admin_recovery_codes (
    id bigint NOT NULL,
    admin_id integer NOT NULL,
    code_hash text NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.admin_recovery_codes OWNER TO jamony_admin;

--
-- Name: admin_recovery_codes_id_seq; Type: SEQUENCE; Schema: public; Owner: jamony_admin
--

CREATE SEQUENCE public.admin_recovery_codes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.admin_recovery_codes_id_seq OWNER TO jamony_admin;

--
-- Name: admin_recovery_codes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: jamony_admin
--

ALTER SEQUENCE public.admin_recovery_codes_id_seq OWNED BY public.admin_recovery_codes.id;


--
-- Name: admin_users; Type: TABLE; Schema: public; Owner: jamony_admin
--

CREATE TABLE public.admin_users (
    id integer NOT NULL,
    nickname text NOT NULL,
    password_hash text NOT NULL,
    role text DEFAULT 'admin'::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    must_change_password boolean DEFAULT false NOT NULL,
    totp_secret text,
    totp_enabled boolean DEFAULT false NOT NULL,
    totp_last_timestep bigint DEFAULT 0 NOT NULL,
    last_login_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    avatar_url text,
    CONSTRAINT admin_users_role_check CHECK ((role = ANY (ARRAY['super_admin'::text, 'admin'::text])))
);


ALTER TABLE public.admin_users OWNER TO jamony_admin;

--
-- Name: admin_users_id_seq; Type: SEQUENCE; Schema: public; Owner: jamony_admin
--

CREATE SEQUENCE public.admin_users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.admin_users_id_seq OWNER TO jamony_admin;

--
-- Name: admin_users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: jamony_admin
--

ALTER SEQUENCE public.admin_users_id_seq OWNED BY public.admin_users.id;


--
-- Name: agreement_acceptances; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.agreement_acceptances (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    agreement_version character varying(20) NOT NULL,
    ip character varying(45),
    user_agent text,
    accepted_at timestamp with time zone DEFAULT now(),
    type character varying(20) DEFAULT 'user_agreement'::character varying NOT NULL
);


ALTER TABLE public.agreement_acceptances OWNER TO postgres;

--
-- Name: agreements; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.agreements (
    id bigint NOT NULL,
    version character varying(20) NOT NULL,
    effective_date date NOT NULL,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now(),
    type character varying(20) DEFAULT 'user_agreement'::character varying NOT NULL
);


ALTER TABLE public.agreements OWNER TO postgres;

--
-- Name: appeals; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.appeals (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    nickname text,
    reason text NOT NULL,
    screenshot_path text,
    snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    reject_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    handled_at timestamp with time zone,
    type character varying(20) DEFAULT 'restriction'::character varying NOT NULL,
    work_id bigint,
    notice_id bigint
);


ALTER TABLE public.appeals OWNER TO postgres;

--
-- Name: appeals_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.appeals_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.appeals_id_seq OWNER TO postgres;

--
-- Name: appeals_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.appeals_id_seq OWNED BY public.appeals.id;


--
-- Name: auth_fail_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.auth_fail_events (
    id bigint NOT NULL,
    ip text NOT NULL,
    kind text NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.auth_fail_events OWNER TO postgres;

--
-- Name: chat_messages; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.chat_messages (
    id bigint NOT NULL,
    room_code character varying(20) NOT NULL,
    user_id bigint NOT NULL,
    nickname character varying(100) NOT NULL,
    avatar_url text DEFAULT ''::text,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.chat_messages OWNER TO postgres;

--
-- Name: chat_messages_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.chat_messages_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.chat_messages_id_seq OWNER TO postgres;

--
-- Name: chat_messages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.chat_messages_id_seq OWNED BY public.chat_messages.id;


--
-- Name: comment_likes; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.comment_likes (
    comment_id bigint NOT NULL,
    user_id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.comment_likes OWNER TO postgres;

--
-- Name: comment_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.comment_reports (
    id bigint NOT NULL,
    comment_id bigint,
    reporter_user_id bigint NOT NULL,
    reason character varying(100),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    snapshot jsonb,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    verdict_at timestamp with time zone
);


ALTER TABLE public.comment_reports OWNER TO postgres;

--
-- Name: comment_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.comment_reports_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.comment_reports_id_seq OWNER TO postgres;

--
-- Name: comment_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.comment_reports_id_seq OWNED BY public.comment_reports.id;


--
-- Name: conversations; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.conversations (
    id bigint NOT NULL,
    user_a_id bigint NOT NULL,
    user_b_id bigint NOT NULL,
    last_message_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT conversations_check CHECK ((user_a_id <> user_b_id))
);


ALTER TABLE public.conversations OWNER TO postgres;

--
-- Name: conversations_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.conversations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.conversations_id_seq OWNER TO postgres;

--
-- Name: conversations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.conversations_id_seq OWNED BY public.conversations.id;


--
-- Name: daily_themes; Type: TABLE; Schema: public; Owner: jamony_admin
--

CREATE TABLE public.daily_themes (
    date date NOT NULL,
    title text NOT NULL,
    emoji text DEFAULT ''::text NOT NULL
);


ALTER TABLE public.daily_themes OWNER TO jamony_admin;

--
-- Name: energy_audit; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.energy_audit (
    id bigint NOT NULL,
    attempt integer DEFAULT 1 NOT NULL,
    session_id bigint,
    track_id bigint,
    work_id bigint,
    gate text NOT NULL,
    file_domain text DEFAULT 'raw'::text NOT NULL,
    range_a numeric(10,3),
    range_b numeric(10,3),
    metric text DEFAULT 'peak'::text NOT NULL,
    value_db numeric(8,1),
    effective_db numeric(8,1),
    verdict text NOT NULL,
    detail jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.energy_audit OWNER TO postgres;

--
-- Name: energy_audit_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.energy_audit_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.energy_audit_id_seq OWNER TO postgres;

--
-- Name: energy_audit_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.energy_audit_id_seq OWNED BY public.energy_audit.id;


--
-- Name: failed_logins; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.failed_logins (
    account text NOT NULL,
    fail_count integer DEFAULT 0 NOT NULL,
    locked_until timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.failed_logins OWNER TO postgres;

--
-- Name: favorites; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.favorites (
    user_id bigint NOT NULL,
    subject_type text NOT NULL,
    subject_id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.favorites OWNER TO postgres;

--
-- Name: feedbacks; Type: TABLE; Schema: public; Owner: jamony_admin
--

CREATE TABLE public.feedbacks (
    id bigint NOT NULL,
    user_id bigint,
    nickname text,
    content text NOT NULL,
    client_version text DEFAULT ''::text,
    ip inet,
    created_at timestamp with time zone DEFAULT now(),
    handled boolean DEFAULT false
);


ALTER TABLE public.feedbacks OWNER TO jamony_admin;

--
-- Name: feedbacks_id_seq; Type: SEQUENCE; Schema: public; Owner: jamony_admin
--

CREATE SEQUENCE public.feedbacks_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.feedbacks_id_seq OWNER TO jamony_admin;

--
-- Name: feedbacks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: jamony_admin
--

ALTER SEQUENCE public.feedbacks_id_seq OWNED BY public.feedbacks.id;


--
-- Name: follows; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.follows (
    follower_id bigint NOT NULL,
    followee_id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.follows OWNER TO postgres;

--
-- Name: messages; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.messages (
    id bigint NOT NULL,
    conversation_id bigint NOT NULL,
    sender_id bigint NOT NULL,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read_at timestamp with time zone
);


ALTER TABLE public.messages OWNER TO postgres;

--
-- Name: messages_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.messages_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.messages_id_seq OWNER TO postgres;

--
-- Name: messages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.messages_id_seq OWNED BY public.messages.id;


--
-- Name: moderation_logs; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.moderation_logs (
    id bigint NOT NULL,
    kind text NOT NULL,
    target_id text,
    user_id bigint,
    nickname text,
    content text NOT NULL,
    verdict text NOT NULL,
    hits jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    channel text DEFAULT 'publish'::text NOT NULL
);


ALTER TABLE public.moderation_logs OWNER TO postgres;

--
-- Name: moderation_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.moderation_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.moderation_logs_id_seq OWNER TO postgres;

--
-- Name: moderation_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.moderation_logs_id_seq OWNED BY public.moderation_logs.id;


--
-- Name: moderation_whitelist; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.moderation_whitelist (
    id bigint NOT NULL,
    word text NOT NULL,
    note text DEFAULT ''::text,
    created_by text DEFAULT ''::text,
    created_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.moderation_whitelist OWNER TO postgres;

--
-- Name: musician_sessions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.musician_sessions (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    room_id bigint NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone
);


ALTER TABLE public.musician_sessions OWNER TO postgres;

--
-- Name: musician_sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.musician_sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.musician_sessions_id_seq OWNER TO postgres;

--
-- Name: musician_sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.musician_sessions_id_seq OWNED BY public.musician_sessions.id;


--
-- Name: notice_comment_likes; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.notice_comment_likes (
    comment_id bigint NOT NULL,
    user_id bigint NOT NULL
);


ALTER TABLE public.notice_comment_likes OWNER TO postgres;

--
-- Name: notice_comment_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.notice_comment_reports (
    id bigint NOT NULL,
    comment_id bigint,
    reporter_user_id bigint NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    snapshot jsonb,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    verdict_at timestamp with time zone
);


ALTER TABLE public.notice_comment_reports OWNER TO postgres;

--
-- Name: notice_comment_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.notice_comment_reports_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.notice_comment_reports_id_seq OWNER TO postgres;

--
-- Name: notice_comment_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.notice_comment_reports_id_seq OWNED BY public.notice_comment_reports.id;


--
-- Name: notice_comments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.notice_comments (
    id bigint NOT NULL,
    notice_id bigint NOT NULL,
    user_id bigint NOT NULL,
    nickname text NOT NULL,
    content text NOT NULL,
    parent_id bigint,
    reply_to_nickname text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.notice_comments OWNER TO postgres;

--
-- Name: notice_comments_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.notice_comments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.notice_comments_id_seq OWNER TO postgres;

--
-- Name: notice_comments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.notice_comments_id_seq OWNED BY public.notice_comments.id;


--
-- Name: notice_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.notice_reports (
    id bigint NOT NULL,
    notice_id bigint,
    reporter_user_id bigint NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    snapshot jsonb,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    verdict_at timestamp with time zone
);


ALTER TABLE public.notice_reports OWNER TO postgres;

--
-- Name: notice_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.notice_reports_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.notice_reports_id_seq OWNER TO postgres;

--
-- Name: notice_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.notice_reports_id_seq OWNED BY public.notice_reports.id;


--
-- Name: notices; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.notices (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    nickname text NOT NULL,
    type text NOT NULL,
    category text,
    title text NOT NULL,
    body text NOT NULL,
    city text DEFAULT '其他'::text NOT NULL,
    style text DEFAULT '未分类'::text NOT NULL,
    jam_time text,
    level text,
    needed_count integer,
    bg_index integer DEFAULT 1 NOT NULL,
    image_url text,
    expire_at timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
    views integer DEFAULT 0 NOT NULL,
    likes integer DEFAULT 0 NOT NULL,
    comments integer DEFAULT 0 NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expire_notified boolean DEFAULT false NOT NULL,
    remind_notified boolean DEFAULT false NOT NULL,
    taken_down_at timestamp with time zone,
    CONSTRAINT notices_type_check CHECK ((type = ANY (ARRAY['offline'::text, 'online'::text])))
);


ALTER TABLE public.notices OWNER TO postgres;

--
-- Name: notices_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.notices_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.notices_id_seq OWNER TO postgres;

--
-- Name: notices_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.notices_id_seq OWNED BY public.notices.id;


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.notifications (
    id bigint NOT NULL,
    recipient_user_id bigint NOT NULL,
    type text NOT NULL,
    notice_id bigint,
    comment_id bigint,
    actor_user_id bigint,
    actor_nickname text,
    count integer DEFAULT 1 NOT NULL,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    message text,
    work_id bigint,
    work_comment_id bigint
);


ALTER TABLE public.notifications OWNER TO postgres;

--
-- Name: notifications_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.notifications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.notifications_id_seq OWNER TO postgres;

--
-- Name: notifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.notifications_id_seq OWNED BY public.notifications.id;


--
-- Name: recording_sessions; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.recording_sessions (
    id bigint NOT NULL,
    room_id bigint NOT NULL,
    index integer NOT NULL,
    duration character varying(10) DEFAULT '0:00'::character varying NOT NULL,
    status character varying(20) DEFAULT 'authorizing'::character varying NOT NULL,
    countdown_seconds integer DEFAULT 60 NOT NULL,
    expires_at timestamp without time zone,
    created_at timestamp without time zone DEFAULT now(),
    publisher_user_id bigint,
    claimed_at timestamp without time zone,
    hidden boolean DEFAULT false NOT NULL,
    dir_name character varying(255) DEFAULT ''::character varying NOT NULL
);


ALTER TABLE public.recording_sessions OWNER TO postgres;

--
-- Name: recording_sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.recording_sessions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.recording_sessions_id_seq OWNER TO postgres;

--
-- Name: recording_sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.recording_sessions_id_seq OWNED BY public.recording_sessions.id;


--
-- Name: room_kicked; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.room_kicked (
    room_id bigint NOT NULL,
    user_id bigint NOT NULL,
    kicked_by integer,
    kicked_at timestamp with time zone DEFAULT now()
);


ALTER TABLE public.room_kicked OWNER TO postgres;

--
-- Name: room_members; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.room_members (
    id bigint NOT NULL,
    room_id bigint NOT NULL,
    user_id bigint NOT NULL,
    nickname character varying(50) NOT NULL,
    role character varying(20) DEFAULT 'listener'::character varying NOT NULL,
    audio_status character varying(20) DEFAULT 'disconnected'::character varying NOT NULL,
    joined_at timestamp without time zone DEFAULT now(),
    last_active_at timestamp without time zone DEFAULT now()
);


ALTER TABLE public.room_members OWNER TO postgres;

--
-- Name: room_members_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.room_members_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.room_members_id_seq OWNER TO postgres;

--
-- Name: room_members_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.room_members_id_seq OWNED BY public.room_members.id;


--
-- Name: room_scores; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.room_scores (
    id bigint NOT NULL,
    room_code character varying(16) NOT NULL,
    name character varying(120) DEFAULT ''::character varying NOT NULL,
    type character varying(10) NOT NULL,
    files jsonb DEFAULT '[]'::jsonb NOT NULL,
    mid_url text,
    tracks jsonb,
    uploaded_by integer,
    uploaded_by_name character varying(50) DEFAULT ''::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.room_scores OWNER TO postgres;

--
-- Name: room_scores_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.room_scores_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.room_scores_id_seq OWNER TO postgres;

--
-- Name: room_scores_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.room_scores_id_seq OWNED BY public.room_scores.id;


--
-- Name: room_visits; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.room_visits (
    id bigint NOT NULL,
    room_id bigint NOT NULL,
    user_id bigint NOT NULL,
    nickname character varying(50) DEFAULT ' '::character varying NOT NULL,
    role character varying(20) DEFAULT 'listener'::character varying NOT NULL,
    joined_at timestamp with time zone DEFAULT now() NOT NULL,
    left_at timestamp with time zone
);


ALTER TABLE public.room_visits OWNER TO postgres;

--
-- Name: room_visits_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.room_visits_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.room_visits_id_seq OWNER TO postgres;

--
-- Name: room_visits_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.room_visits_id_seq OWNED BY public.room_visits.id;


--
-- Name: rooms; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.rooms (
    id bigint NOT NULL,
    name character varying(100) NOT NULL,
    description text DEFAULT ''::text,
    style character varying(50) DEFAULT ''::character varying,
    host_id bigint,
    is_private boolean DEFAULT false,
    password character varying(255) DEFAULT ''::character varying,
    max_musicians integer DEFAULT 8,
    status character varying(20) DEFAULT 'waiting'::character varying,
    server_port integer NOT NULL,
    created_at timestamp without time zone DEFAULT now(),
    icecast_port integer DEFAULT 0,
    current_theme text DEFAULT ''::text,
    current_chords text DEFAULT ''::text,
    current_bpm integer DEFAULT 0,
    recording_active boolean DEFAULT false NOT NULL,
    drums_used_this_recording boolean DEFAULT false,
    room_code character(8) NOT NULL,
    proficiency text,
    recording_started_at timestamp with time zone,
    current_score text,
    gp_state text,
    current_program text,
    program_state text,
    stream_violation_count integer DEFAULT 0 NOT NULL,
    closed_at timestamp with time zone,
    members_snapshot jsonb,
    peak_members integer DEFAULT 0 NOT NULL
);


ALTER TABLE public.rooms OWNER TO postgres;

--
-- Name: COLUMN rooms.password; Type: COMMENT; Schema: public; Owner: postgres
--

COMMENT ON COLUMN public.rooms.password IS '加密房间密码（明文，便于房主/成员分享）；null = 公开房';


--
-- Name: rooms_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.rooms_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.rooms_id_seq OWNER TO postgres;

--
-- Name: rooms_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.rooms_id_seq OWNED BY public.rooms.id;


--
-- Name: session_tracks; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.session_tracks (
    id bigint NOT NULL,
    session_id bigint NOT NULL,
    user_id bigint,
    is_system boolean DEFAULT false NOT NULL,
    nickname character varying(50) NOT NULL,
    instrument_category character varying(30) DEFAULT ''::character varying NOT NULL,
    allow_use boolean,
    allow_attribution boolean,
    allow_download boolean,
    use_locked boolean DEFAULT false NOT NULL,
    attribution_locked boolean DEFAULT false NOT NULL,
    file_path character varying(500),
    created_at timestamp without time zone DEFAULT now(),
    normalized boolean DEFAULT false NOT NULL
);


ALTER TABLE public.session_tracks OWNER TO postgres;

--
-- Name: session_tracks_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.session_tracks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.session_tracks_id_seq OWNER TO postgres;

--
-- Name: session_tracks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.session_tracks_id_seq OWNED BY public.session_tracks.id;


--
-- Name: site_config; Type: TABLE; Schema: public; Owner: jamony_admin
--

CREATE TABLE public.site_config (
    key text NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by text
);


ALTER TABLE public.site_config OWNER TO jamony_admin;

--
-- Name: site_stats; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.site_stats (
    day date NOT NULL,
    site_pv integer DEFAULT 0 NOT NULL,
    download_hits integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.site_stats OWNER TO postgres;

--
-- Name: sms_codes; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.sms_codes (
    id bigint NOT NULL,
    phone character varying(20) NOT NULL,
    code_hash text NOT NULL,
    scene character varying(20) DEFAULT 'login'::character varying NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    consumed boolean DEFAULT false NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    superseded boolean DEFAULT false NOT NULL,
    ip text DEFAULT ''::text NOT NULL
);


ALTER TABLE public.sms_codes OWNER TO postgres;

--
-- Name: stream_samples; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.stream_samples (
    id bigint NOT NULL,
    room_id bigint NOT NULL,
    room_code text DEFAULT ''::text NOT NULL,
    present_user_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    verdict text DEFAULT 'pending'::text NOT NULL,
    transcript text DEFAULT ''::text NOT NULL,
    file_path text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.stream_samples OWNER TO postgres;

--
-- Name: stream_samples_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.stream_samples_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.stream_samples_id_seq OWNER TO postgres;

--
-- Name: stream_samples_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.stream_samples_id_seq OWNED BY public.stream_samples.id;


--
-- Name: telemetry_events; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.telemetry_events (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    client_version character varying(20),
    platform character varying(10),
    event_type character varying(40) NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.telemetry_events OWNER TO postgres;

--
-- Name: tracks; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.tracks (
    id bigint NOT NULL,
    title character varying(100) NOT NULL,
    author_id bigint,
    author_name character varying(50) NOT NULL,
    type character varying(20) DEFAULT 'jam'::character varying NOT NULL,
    scale character varying(20) DEFAULT 'solo'::character varying NOT NULL,
    nature character varying(20) DEFAULT 'original'::character varying NOT NULL,
    styles text[] DEFAULT '{}'::text[],
    instruments text[] DEFAULT '{}'::text[],
    plays integer DEFAULT 0,
    likes integer DEFAULT 0,
    comments integer DEFAULT 0,
    duration character varying(10) DEFAULT '0:00'::character varying NOT NULL,
    date date DEFAULT CURRENT_DATE NOT NULL,
    members text[] DEFAULT '{}'::text[],
    cover_image character varying(500) DEFAULT ''::character varying,
    created_at timestamp without time zone DEFAULT now()
);


ALTER TABLE public.tracks OWNER TO postgres;

--
-- Name: tracks_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.tracks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.tracks_id_seq OWNER TO postgres;

--
-- Name: tracks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.tracks_id_seq OWNED BY public.tracks.id;


--
-- Name: user_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.user_reports (
    id bigint NOT NULL,
    reported_user_id bigint NOT NULL,
    reporter_user_id bigint NOT NULL,
    categories text[] NOT NULL,
    reason character varying(400) NOT NULL,
    image_url character varying(255),
    snapshot jsonb,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    verdict_at timestamp with time zone
);


ALTER TABLE public.user_reports OWNER TO postgres;

--
-- Name: user_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.user_reports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.user_reports_id_seq OWNER TO postgres;

--
-- Name: user_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.user_reports_id_seq OWNED BY public.user_reports.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.users (
    id bigint NOT NULL,
    nickname character varying(50) NOT NULL,
    phone character varying(20),
    email character varying(100),
    password_hash character varying(255),
    bio text DEFAULT ''::text,
    city character varying(100) DEFAULT ''::character varying,
    primary_instrument character varying(50) DEFAULT '未设置'::character varying NOT NULL,
    styles text[] DEFAULT '{}'::text[],
    avatar_index integer DEFAULT 1,
    avatar_url character varying(500) DEFAULT ''::character varying,
    level integer DEFAULT 1,
    points integer DEFAULT 0,
    works_count integer DEFAULT 0,
    jam_count integer DEFAULT 0,
    total_likes integer DEFAULT 0,
    followers_count integer DEFAULT 0,
    created_at timestamp without time zone DEFAULT now(),
    updated_at timestamp without time zone DEFAULT now(),
    gender character varying(10) DEFAULT ''::character varying NOT NULL,
    instrument_category character varying(30) DEFAULT ''::character varying NOT NULL,
    signature character varying(200) DEFAULT ''::character varying NOT NULL,
    is_system boolean DEFAULT false,
    follow_list_private boolean DEFAULT false NOT NULL,
    is_seed boolean DEFAULT false NOT NULL,
    musician_seconds_archive bigint DEFAULT 0 NOT NULL,
    last_seen_at timestamp with time zone,
    restriction text DEFAULT 'normal'::text NOT NULL,
    restricted_until timestamp with time zone,
    restricted_at timestamp with time zone,
    restricted_count integer DEFAULT 0 NOT NULL,
    demoted_count integer DEFAULT 0 NOT NULL,
    banned_count integer DEFAULT 0 NOT NULL,
    demote_cycle_count integer DEFAULT 0 NOT NULL,
    auto_ban_rounds integer DEFAULT 0 NOT NULL,
    room_violation_present_count integer DEFAULT 0 NOT NULL,
    birthday date,
    birthday_visible boolean DEFAULT false NOT NULL, -- 1229 生日公开开关(欢哥令「他人可见」): 开+已填→by-nickname 下发
    nickname_updated_at timestamp with time zone,
    rebind_at timestamp with time zone,
    rebind_from_phone character varying(20),
    token_version integer DEFAULT 0 NOT NULL,
    deletion_requested_at timestamp with time zone,
    deleted_at timestamp with time zone
);


ALTER TABLE public.users OWNER TO postgres;

--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.users_id_seq OWNER TO postgres;

--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: work_authors; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.work_authors (
    id bigint NOT NULL,
    work_id bigint NOT NULL,
    user_id bigint,
    nickname character varying(50) NOT NULL,
    instrument_category character varying(50) DEFAULT ''::character varying,
    is_anonymous boolean DEFAULT false,
    created_at timestamp without time zone DEFAULT now()
);


ALTER TABLE public.work_authors OWNER TO postgres;

--
-- Name: work_authors_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.work_authors_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.work_authors_id_seq OWNER TO postgres;

--
-- Name: work_authors_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.work_authors_id_seq OWNED BY public.work_authors.id;


--
-- Name: work_comments; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.work_comments (
    id bigint NOT NULL,
    work_id bigint NOT NULL,
    user_id bigint NOT NULL,
    nickname character varying(50) NOT NULL,
    content character varying(200) NOT NULL,
    parent_id bigint,
    reply_to_nickname character varying(50),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE public.work_comments OWNER TO postgres;

--
-- Name: work_comments_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.work_comments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.work_comments_id_seq OWNER TO postgres;

--
-- Name: work_comments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.work_comments_id_seq OWNED BY public.work_comments.id;


--
-- Name: work_reports; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.work_reports (
    id bigint NOT NULL,
    work_id bigint NOT NULL,
    reporter_user_id bigint NOT NULL,
    reason text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    snapshot jsonb,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    verdict_at timestamp with time zone
);


ALTER TABLE public.work_reports OWNER TO postgres;

--
-- Name: work_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.work_reports_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.work_reports_id_seq OWNER TO postgres;

--
-- Name: work_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.work_reports_id_seq OWNED BY public.work_reports.id;


--
-- Name: works; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.works (
    id bigint NOT NULL,
    room_id bigint NOT NULL,
    session_id bigint NOT NULL,
    publisher_user_id bigint NOT NULL,
    title character varying(100) NOT NULL,
    style character varying(20) NOT NULL,
    copyright_type character varying(10) NOT NULL,
    cover_song character varying(100) DEFAULT ''::character varying,
    cover_author character varying(100) DEFAULT ''::character varying,
    source character varying(200) DEFAULT ''::character varying,
    description character varying(200) DEFAULT ''::character varying,
    duration character varying(10) DEFAULT ''::character varying,
    cover_gradient text DEFAULT ''::text,
    cover_image_path character varying(500) DEFAULT ''::character varying,
    has_drum_track boolean DEFAULT false,
    agreed boolean DEFAULT true,
    mp3_path character varying(500) DEFAULT ''::character varying NOT NULL,
    status character varying(20) DEFAULT 'published'::character varying,
    created_at timestamp without time zone DEFAULT now(),
    plays integer DEFAULT 0,
    likes integer DEFAULT 0,
    comments integer DEFAULT 0,
    audio_review text,
    audio_transcript text DEFAULT ' '::text NOT NULL,
    audio_reviewed_at timestamp with time zone,
    asr_task_id text DEFAULT ' '::text NOT NULL,
    mix_params jsonb,
    taken_down_at timestamp with time zone,
    allow_public_download boolean DEFAULT false NOT NULL,  -- 1207晚 下载工程(migration add-work-download.sql)
    lyrics text DEFAULT ''::text NOT NULL  -- 1208凌晨 歌词工程(migration add-work-lyrics.sql)
);


ALTER TABLE public.works OWNER TO postgres;

--
-- Name: works_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.works_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.works_id_seq OWNER TO postgres;

--
-- Name: works_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.works_id_seq OWNED BY public.works.id;


--
-- Name: works_likes; Type: TABLE; Schema: public; Owner: postgres
--

CREATE TABLE public.works_likes (
    id bigint NOT NULL,
    work_id bigint NOT NULL,
    user_id bigint NOT NULL,
    created_at timestamp without time zone DEFAULT now()
);


ALTER TABLE public.works_likes OWNER TO postgres;

--
-- Name: works_likes_id_seq; Type: SEQUENCE; Schema: public; Owner: postgres
--

CREATE SEQUENCE public.works_likes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.works_likes_id_seq OWNER TO postgres;

--
-- Name: works_likes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: postgres
--

ALTER SEQUENCE public.works_likes_id_seq OWNED BY public.works_likes.id;


--
-- Name: admin_audit_log id; Type: DEFAULT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.admin_audit_log ALTER COLUMN id SET DEFAULT nextval('public.admin_audit_log_id_seq'::regclass);


--
-- Name: admin_recovery_codes id; Type: DEFAULT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.admin_recovery_codes ALTER COLUMN id SET DEFAULT nextval('public.admin_recovery_codes_id_seq'::regclass);


--
-- Name: admin_users id; Type: DEFAULT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.admin_users ALTER COLUMN id SET DEFAULT nextval('public.admin_users_id_seq'::regclass);


--
-- Name: appeals id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appeals ALTER COLUMN id SET DEFAULT nextval('public.appeals_id_seq'::regclass);


--
-- Name: chat_messages id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.chat_messages ALTER COLUMN id SET DEFAULT nextval('public.chat_messages_id_seq'::regclass);


--
-- Name: comment_reports id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.comment_reports ALTER COLUMN id SET DEFAULT nextval('public.comment_reports_id_seq'::regclass);


--
-- Name: conversations id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.conversations ALTER COLUMN id SET DEFAULT nextval('public.conversations_id_seq'::regclass);


--
-- Name: energy_audit id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_audit ALTER COLUMN id SET DEFAULT nextval('public.energy_audit_id_seq'::regclass);


--
-- Name: feedbacks id; Type: DEFAULT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.feedbacks ALTER COLUMN id SET DEFAULT nextval('public.feedbacks_id_seq'::regclass);


--
-- Name: messages id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.messages ALTER COLUMN id SET DEFAULT nextval('public.messages_id_seq'::regclass);


--
-- Name: moderation_logs id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.moderation_logs ALTER COLUMN id SET DEFAULT nextval('public.moderation_logs_id_seq'::regclass);


--
-- Name: musician_sessions id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.musician_sessions ALTER COLUMN id SET DEFAULT nextval('public.musician_sessions_id_seq'::regclass);


--
-- Name: notice_comment_reports id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comment_reports ALTER COLUMN id SET DEFAULT nextval('public.notice_comment_reports_id_seq'::regclass);


--
-- Name: notice_comments id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comments ALTER COLUMN id SET DEFAULT nextval('public.notice_comments_id_seq'::regclass);


--
-- Name: notice_reports id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_reports ALTER COLUMN id SET DEFAULT nextval('public.notice_reports_id_seq'::regclass);


--
-- Name: notices id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notices ALTER COLUMN id SET DEFAULT nextval('public.notices_id_seq'::regclass);


--
-- Name: notifications id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications ALTER COLUMN id SET DEFAULT nextval('public.notifications_id_seq'::regclass);


--
-- Name: recording_sessions id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.recording_sessions ALTER COLUMN id SET DEFAULT nextval('public.recording_sessions_id_seq'::regclass);


--
-- Name: room_members id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_members ALTER COLUMN id SET DEFAULT nextval('public.room_members_id_seq'::regclass);


--
-- Name: room_scores id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_scores ALTER COLUMN id SET DEFAULT nextval('public.room_scores_id_seq'::regclass);


--
-- Name: room_visits id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_visits ALTER COLUMN id SET DEFAULT nextval('public.room_visits_id_seq'::regclass);


--
-- Name: rooms id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.rooms ALTER COLUMN id SET DEFAULT nextval('public.rooms_id_seq'::regclass);


--
-- Name: session_tracks id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_tracks ALTER COLUMN id SET DEFAULT nextval('public.session_tracks_id_seq'::regclass);


--
-- Name: stream_samples id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stream_samples ALTER COLUMN id SET DEFAULT nextval('public.stream_samples_id_seq'::regclass);


--
-- Name: tracks id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.tracks ALTER COLUMN id SET DEFAULT nextval('public.tracks_id_seq'::regclass);


--
-- Name: user_reports id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_reports ALTER COLUMN id SET DEFAULT nextval('public.user_reports_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: work_authors id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_authors ALTER COLUMN id SET DEFAULT nextval('public.work_authors_id_seq'::regclass);


--
-- Name: work_comments id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_comments ALTER COLUMN id SET DEFAULT nextval('public.work_comments_id_seq'::regclass);


--
-- Name: work_reports id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_reports ALTER COLUMN id SET DEFAULT nextval('public.work_reports_id_seq'::regclass);


--
-- Name: works id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.works ALTER COLUMN id SET DEFAULT nextval('public.works_id_seq'::regclass);


--
-- Name: works_likes id; Type: DEFAULT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.works_likes ALTER COLUMN id SET DEFAULT nextval('public.works_likes_id_seq'::regclass);


--
-- Name: admin_audit_log admin_audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.admin_audit_log
    ADD CONSTRAINT admin_audit_log_pkey PRIMARY KEY (id);


--
-- Name: admin_recovery_codes admin_recovery_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.admin_recovery_codes
    ADD CONSTRAINT admin_recovery_codes_pkey PRIMARY KEY (id);


--
-- Name: admin_users admin_users_nickname_key; Type: CONSTRAINT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.admin_users
    ADD CONSTRAINT admin_users_nickname_key UNIQUE (nickname);


--
-- Name: admin_users admin_users_pkey; Type: CONSTRAINT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.admin_users
    ADD CONSTRAINT admin_users_pkey PRIMARY KEY (id);


--
-- Name: agreement_acceptances agreement_acceptances_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.agreement_acceptances
    ADD CONSTRAINT agreement_acceptances_pkey PRIMARY KEY (id);


--
-- Name: agreements agreements_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.agreements
    ADD CONSTRAINT agreements_pkey PRIMARY KEY (id);


--
-- Name: appeals appeals_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appeals
    ADD CONSTRAINT appeals_pkey PRIMARY KEY (id);


--
-- Name: auth_fail_events auth_fail_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.auth_fail_events
    ADD CONSTRAINT auth_fail_events_pkey PRIMARY KEY (id);


--
-- Name: chat_messages chat_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.chat_messages
    ADD CONSTRAINT chat_messages_pkey PRIMARY KEY (id);


--
-- Name: comment_likes comment_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.comment_likes
    ADD CONSTRAINT comment_likes_pkey PRIMARY KEY (comment_id, user_id);


--
-- Name: comment_reports comment_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.comment_reports
    ADD CONSTRAINT comment_reports_pkey PRIMARY KEY (id);


--
-- Name: conversations conversations_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_pkey PRIMARY KEY (id);


--
-- Name: daily_themes daily_themes_pkey; Type: CONSTRAINT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.daily_themes
    ADD CONSTRAINT daily_themes_pkey PRIMARY KEY (date);


--
-- Name: energy_audit energy_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.energy_audit
    ADD CONSTRAINT energy_audit_pkey PRIMARY KEY (id);


--
-- Name: failed_logins failed_logins_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.failed_logins
    ADD CONSTRAINT failed_logins_pkey PRIMARY KEY (account);


--
-- Name: favorites favorites_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.favorites
    ADD CONSTRAINT favorites_pkey PRIMARY KEY (user_id, subject_type, subject_id);


--
-- Name: feedbacks feedbacks_pkey; Type: CONSTRAINT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.feedbacks
    ADD CONSTRAINT feedbacks_pkey PRIMARY KEY (id);


--
-- Name: follows follows_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.follows
    ADD CONSTRAINT follows_pkey PRIMARY KEY (follower_id, followee_id);


--
-- Name: messages messages_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_pkey PRIMARY KEY (id);


--
-- Name: moderation_logs moderation_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.moderation_logs
    ADD CONSTRAINT moderation_logs_pkey PRIMARY KEY (id);


--
-- Name: moderation_whitelist moderation_whitelist_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.moderation_whitelist
    ADD CONSTRAINT moderation_whitelist_pkey PRIMARY KEY (id);


--
-- Name: moderation_whitelist moderation_whitelist_word_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.moderation_whitelist
    ADD CONSTRAINT moderation_whitelist_word_key UNIQUE (word);


--
-- Name: musician_sessions musician_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.musician_sessions
    ADD CONSTRAINT musician_sessions_pkey PRIMARY KEY (id);


--
-- Name: notice_comment_likes notice_comment_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comment_likes
    ADD CONSTRAINT notice_comment_likes_pkey PRIMARY KEY (comment_id, user_id);


--
-- Name: notice_comment_reports notice_comment_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comment_reports
    ADD CONSTRAINT notice_comment_reports_pkey PRIMARY KEY (id);


--
-- Name: notice_comments notice_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comments
    ADD CONSTRAINT notice_comments_pkey PRIMARY KEY (id);


--
-- Name: notice_reports notice_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_reports
    ADD CONSTRAINT notice_reports_pkey PRIMARY KEY (id);


--
-- Name: notices notices_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notices
    ADD CONSTRAINT notices_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: recording_sessions recording_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.recording_sessions
    ADD CONSTRAINT recording_sessions_pkey PRIMARY KEY (id);


--
-- Name: room_kicked room_kicked_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_kicked
    ADD CONSTRAINT room_kicked_pkey PRIMARY KEY (room_id, user_id);


--
-- Name: room_members room_members_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_members
    ADD CONSTRAINT room_members_pkey PRIMARY KEY (id);


--
-- Name: room_members room_members_room_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_members
    ADD CONSTRAINT room_members_room_id_user_id_key UNIQUE (room_id, user_id);


--
-- Name: room_scores room_scores_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_scores
    ADD CONSTRAINT room_scores_pkey PRIMARY KEY (id);


--
-- Name: room_visits room_visits_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_visits
    ADD CONSTRAINT room_visits_pkey PRIMARY KEY (id);


--
-- Name: rooms rooms_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT rooms_pkey PRIMARY KEY (id);


--
-- Name: session_tracks session_tracks_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_tracks
    ADD CONSTRAINT session_tracks_pkey PRIMARY KEY (id);


--
-- Name: site_config site_config_pkey; Type: CONSTRAINT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.site_config
    ADD CONSTRAINT site_config_pkey PRIMARY KEY (key);


--
-- Name: site_stats site_stats_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.site_stats
    ADD CONSTRAINT site_stats_pkey PRIMARY KEY (day);


--
-- Name: sms_codes sms_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.sms_codes
    ADD CONSTRAINT sms_codes_pkey PRIMARY KEY (id);


--
-- Name: stream_samples stream_samples_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.stream_samples
    ADD CONSTRAINT stream_samples_pkey PRIMARY KEY (id);


--
-- Name: telemetry_events telemetry_events_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.telemetry_events
    ADD CONSTRAINT telemetry_events_pkey PRIMARY KEY (id);


--
-- Name: tracks tracks_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.tracks
    ADD CONSTRAINT tracks_pkey PRIMARY KEY (id);


--
-- Name: user_reports user_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_reports
    ADD CONSTRAINT user_reports_pkey PRIMARY KEY (id);


--
-- Name: users users_nickname_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_nickname_key UNIQUE (nickname);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: work_authors work_authors_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_authors
    ADD CONSTRAINT work_authors_pkey PRIMARY KEY (id);


--
-- Name: work_comments work_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_comments
    ADD CONSTRAINT work_comments_pkey PRIMARY KEY (id);


--
-- Name: work_reports work_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_reports
    ADD CONSTRAINT work_reports_pkey PRIMARY KEY (id);


--
-- Name: works_likes works_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.works_likes
    ADD CONSTRAINT works_likes_pkey PRIMARY KEY (id);


--
-- Name: works_likes works_likes_work_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.works_likes
    ADD CONSTRAINT works_likes_work_id_user_id_key UNIQUE (work_id, user_id);


--
-- Name: works works_pkey; Type: CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.works
    ADD CONSTRAINT works_pkey PRIMARY KEY (id);


--
-- Name: conversations_pair_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX conversations_pair_idx ON public.conversations USING btree (user_a_id, user_b_id);


--
-- Name: conversations_user_a_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX conversations_user_a_idx ON public.conversations USING btree (user_a_id);


--
-- Name: conversations_user_b_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX conversations_user_b_idx ON public.conversations USING btree (user_b_id);


--
-- Name: favorites_user_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX favorites_user_idx ON public.favorites USING btree (user_id, subject_type);


--
-- Name: idx_agreement_acceptances; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX idx_agreement_acceptances ON public.agreement_acceptances USING btree (user_id, type, agreement_version);


--
-- Name: idx_agreements_type_version; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX idx_agreements_type_version ON public.agreements USING btree (type, version);


--
-- Name: idx_appeals_status_time; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_appeals_status_time ON public.appeals USING btree (status, created_at DESC);


--
-- Name: idx_appeals_user_time; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_appeals_user_time ON public.appeals USING btree (user_id, created_at DESC);


--
-- Name: idx_auth_fail_events_ip_kind_at; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_auth_fail_events_ip_kind_at ON public.auth_fail_events USING btree (ip, kind, at);


--
-- Name: idx_chat_messages_created; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_chat_messages_created ON public.chat_messages USING btree (created_at);


--
-- Name: idx_chat_messages_room; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_chat_messages_room ON public.chat_messages USING btree (room_code);


--
-- Name: idx_chat_messages_user; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_chat_messages_user ON public.chat_messages USING btree (user_id);


--
-- Name: idx_energy_audit_session; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_energy_audit_session ON public.energy_audit USING btree (session_id, gate);


--
-- Name: idx_feedbacks_created; Type: INDEX; Schema: public; Owner: jamony_admin
--

CREATE INDEX idx_feedbacks_created ON public.feedbacks USING btree (created_at DESC);


--
-- Name: idx_follows_followee; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_follows_followee ON public.follows USING btree (followee_id);


--
-- Name: idx_follows_follower; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_follows_follower ON public.follows USING btree (follower_id);


--
-- Name: idx_moderation_logs_kind_time; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_moderation_logs_kind_time ON public.moderation_logs USING btree (kind, created_at DESC);


--
-- Name: idx_moderation_logs_user_time; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_moderation_logs_user_time ON public.moderation_logs USING btree (user_id, created_at DESC);


--
-- Name: idx_room_scores_code; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_room_scores_code ON public.room_scores USING btree (room_code);


--
-- Name: idx_room_visits_open; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_room_visits_open ON public.room_visits USING btree (room_id, user_id) WHERE (left_at IS NULL);


--
-- Name: idx_room_visits_room; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_room_visits_room ON public.room_visits USING btree (room_id);


--
-- Name: idx_sms_codes_ip_created; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_sms_codes_ip_created ON public.sms_codes USING btree (ip, created_at);


--
-- Name: idx_sms_codes_phone; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_sms_codes_phone ON public.sms_codes USING btree (phone, created_at DESC);


--
-- Name: idx_sms_codes_phone_created; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_sms_codes_phone_created ON public.sms_codes USING btree (phone, created_at);


--
-- Name: idx_telemetry_events_created; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_telemetry_events_created ON public.telemetry_events USING btree (created_at DESC);


--
-- Name: idx_telemetry_events_type; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_telemetry_events_type ON public.telemetry_events USING btree (event_type, created_at DESC);


--
-- Name: idx_telemetry_events_user; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_telemetry_events_user ON public.telemetry_events USING btree (user_id, created_at DESC);


--
-- Name: idx_users_phone; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX idx_users_phone ON public.users USING btree (phone) WHERE (phone IS NOT NULL);


--
-- Name: idx_work_authors_work; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_work_authors_work ON public.work_authors USING btree (work_id);


--
-- Name: idx_works_room; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_works_room ON public.works USING btree (room_id);


--
-- Name: idx_works_session; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX idx_works_session ON public.works USING btree (session_id);


--
-- Name: messages_conversation_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX messages_conversation_idx ON public.messages USING btree (conversation_id, created_at DESC);


--
-- Name: musician_sessions_open_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX musician_sessions_open_idx ON public.musician_sessions USING btree (user_id, room_id) WHERE (ended_at IS NULL);


--
-- Name: musician_sessions_user_started_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX musician_sessions_user_started_idx ON public.musician_sessions USING btree (user_id, started_at);


--
-- Name: notice_comments_notice_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX notice_comments_notice_id_idx ON public.notice_comments USING btree (notice_id);


--
-- Name: notice_reports_notice_id_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX notice_reports_notice_id_idx ON public.notice_reports USING btree (notice_id);


--
-- Name: notices_created_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX notices_created_at_idx ON public.notices USING btree (created_at DESC);


--
-- Name: notices_expire_at_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX notices_expire_at_idx ON public.notices USING btree (expire_at);


--
-- Name: notices_type_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX notices_type_idx ON public.notices USING btree (type);


--
-- Name: notifications_recipient_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX notifications_recipient_idx ON public.notifications USING btree (recipient_user_id, read_at);


--
-- Name: rooms_room_code_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE UNIQUE INDEX rooms_room_code_idx ON public.rooms USING btree (room_code);


--
-- Name: user_reports_created_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX user_reports_created_idx ON public.user_reports USING btree (created_at);


--
-- Name: user_reports_reported_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX user_reports_reported_idx ON public.user_reports USING btree (reported_user_id);


--
-- Name: user_reports_reporter_idx; Type: INDEX; Schema: public; Owner: postgres
--

CREATE INDEX user_reports_reporter_idx ON public.user_reports USING btree (reporter_user_id);


--
-- Name: admin_audit_log admin_audit_log_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.admin_audit_log
    ADD CONSTRAINT admin_audit_log_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public.admin_users(id) ON DELETE SET NULL;


--
-- Name: admin_recovery_codes admin_recovery_codes_admin_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: jamony_admin
--

ALTER TABLE ONLY public.admin_recovery_codes
    ADD CONSTRAINT admin_recovery_codes_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public.admin_users(id) ON DELETE CASCADE;


--
-- Name: appeals appeals_notice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appeals
    ADD CONSTRAINT appeals_notice_id_fkey FOREIGN KEY (notice_id) REFERENCES public.notices(id) ON DELETE SET NULL;


--
-- Name: appeals appeals_work_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.appeals
    ADD CONSTRAINT appeals_work_id_fkey FOREIGN KEY (work_id) REFERENCES public.works(id) ON DELETE SET NULL;


--
-- Name: comment_likes comment_likes_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.comment_likes
    ADD CONSTRAINT comment_likes_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.work_comments(id) ON DELETE CASCADE;


--
-- Name: comment_likes comment_likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.comment_likes
    ADD CONSTRAINT comment_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: comment_reports comment_reports_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.comment_reports
    ADD CONSTRAINT comment_reports_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.work_comments(id) ON DELETE SET NULL;


--
-- Name: comment_reports comment_reports_reporter_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.comment_reports
    ADD CONSTRAINT comment_reports_reporter_user_id_fkey FOREIGN KEY (reporter_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: conversations conversations_user_a_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_user_a_id_fkey FOREIGN KEY (user_a_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: conversations conversations_user_b_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.conversations
    ADD CONSTRAINT conversations_user_b_id_fkey FOREIGN KEY (user_b_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: favorites favorites_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.favorites
    ADD CONSTRAINT favorites_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: follows follows_followee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.follows
    ADD CONSTRAINT follows_followee_id_fkey FOREIGN KEY (followee_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: follows follows_follower_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.follows
    ADD CONSTRAINT follows_follower_id_fkey FOREIGN KEY (follower_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: messages messages_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE;


--
-- Name: messages messages_sender_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.messages
    ADD CONSTRAINT messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: musician_sessions musician_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.musician_sessions
    ADD CONSTRAINT musician_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notice_comment_likes notice_comment_likes_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comment_likes
    ADD CONSTRAINT notice_comment_likes_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.notice_comments(id) ON DELETE CASCADE;


--
-- Name: notice_comment_likes notice_comment_likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comment_likes
    ADD CONSTRAINT notice_comment_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notice_comment_reports notice_comment_reports_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comment_reports
    ADD CONSTRAINT notice_comment_reports_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.notice_comments(id) ON DELETE SET NULL;


--
-- Name: notice_comment_reports notice_comment_reports_reporter_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comment_reports
    ADD CONSTRAINT notice_comment_reports_reporter_user_id_fkey FOREIGN KEY (reporter_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notice_comments notice_comments_notice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comments
    ADD CONSTRAINT notice_comments_notice_id_fkey FOREIGN KEY (notice_id) REFERENCES public.notices(id) ON DELETE CASCADE;


--
-- Name: notice_comments notice_comments_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comments
    ADD CONSTRAINT notice_comments_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.notice_comments(id) ON DELETE CASCADE;


--
-- Name: notice_comments notice_comments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_comments
    ADD CONSTRAINT notice_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notice_reports notice_reports_notice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_reports
    ADD CONSTRAINT notice_reports_notice_id_fkey FOREIGN KEY (notice_id) REFERENCES public.notices(id) ON DELETE SET NULL;


--
-- Name: notice_reports notice_reports_reporter_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notice_reports
    ADD CONSTRAINT notice_reports_reporter_user_id_fkey FOREIGN KEY (reporter_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notices notices_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notices
    ADD CONSTRAINT notices_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.notice_comments(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_notice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_notice_id_fkey FOREIGN KEY (notice_id) REFERENCES public.notices(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_recipient_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_recipient_user_id_fkey FOREIGN KEY (recipient_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_work_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_work_comment_id_fkey FOREIGN KEY (work_comment_id) REFERENCES public.work_comments(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_work_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_work_id_fkey FOREIGN KEY (work_id) REFERENCES public.works(id) ON DELETE CASCADE;


--
-- Name: recording_sessions recording_sessions_publisher_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.recording_sessions
    ADD CONSTRAINT recording_sessions_publisher_user_id_fkey FOREIGN KEY (publisher_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: recording_sessions recording_sessions_room_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.recording_sessions
    ADD CONSTRAINT recording_sessions_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(id) ON DELETE CASCADE;


--
-- Name: room_kicked room_kicked_kicked_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_kicked
    ADD CONSTRAINT room_kicked_kicked_by_fkey FOREIGN KEY (kicked_by) REFERENCES public.users(id);


--
-- Name: room_kicked room_kicked_room_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_kicked
    ADD CONSTRAINT room_kicked_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(id) ON DELETE CASCADE;


--
-- Name: room_kicked room_kicked_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_kicked
    ADD CONSTRAINT room_kicked_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: room_members room_members_room_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_members
    ADD CONSTRAINT room_members_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(id) ON DELETE CASCADE;


--
-- Name: room_members room_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.room_members
    ADD CONSTRAINT room_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: rooms rooms_host_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT rooms_host_id_fkey FOREIGN KEY (host_id) REFERENCES public.users(id);


--
-- Name: session_tracks session_tracks_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_tracks
    ADD CONSTRAINT session_tracks_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.recording_sessions(id) ON DELETE CASCADE;


--
-- Name: session_tracks session_tracks_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.session_tracks
    ADD CONSTRAINT session_tracks_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: tracks tracks_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.tracks
    ADD CONSTRAINT tracks_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.users(id);


--
-- Name: user_reports user_reports_reported_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_reports
    ADD CONSTRAINT user_reports_reported_user_id_fkey FOREIGN KEY (reported_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_reports user_reports_reporter_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.user_reports
    ADD CONSTRAINT user_reports_reporter_user_id_fkey FOREIGN KEY (reporter_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: work_authors work_authors_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_authors
    ADD CONSTRAINT work_authors_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: work_authors work_authors_work_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_authors
    ADD CONSTRAINT work_authors_work_id_fkey FOREIGN KEY (work_id) REFERENCES public.works(id);


--
-- Name: work_comments work_comments_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_comments
    ADD CONSTRAINT work_comments_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.work_comments(id) ON DELETE CASCADE;


--
-- Name: work_comments work_comments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_comments
    ADD CONSTRAINT work_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: work_comments work_comments_work_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.work_comments
    ADD CONSTRAINT work_comments_work_id_fkey FOREIGN KEY (work_id) REFERENCES public.works(id) ON DELETE CASCADE;


--
-- Name: works_likes works_likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.works_likes
    ADD CONSTRAINT works_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: works_likes works_likes_work_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.works_likes
    ADD CONSTRAINT works_likes_work_id_fkey FOREIGN KEY (work_id) REFERENCES public.works(id) ON DELETE CASCADE;


--
-- Name: works works_publisher_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.works
    ADD CONSTRAINT works_publisher_user_id_fkey FOREIGN KEY (publisher_user_id) REFERENCES public.users(id);


--
-- Name: works works_room_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.works
    ADD CONSTRAINT works_room_id_fkey FOREIGN KEY (room_id) REFERENCES public.rooms(id);


--
-- Name: works works_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: postgres
--

ALTER TABLE ONLY public.works
    ADD CONSTRAINT works_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.recording_sessions(id);


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: pg_database_owner
--

GRANT USAGE ON SCHEMA public TO jamony_api;
GRANT USAGE ON SCHEMA public TO jamony_admin;


--
-- Name: TABLE agreement_acceptances; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT ON TABLE public.agreement_acceptances TO jamony_api;
GRANT SELECT ON TABLE public.agreement_acceptances TO jamony_admin;


--
-- Name: TABLE agreements; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT ON TABLE public.agreements TO jamony_api;
GRANT SELECT,INSERT ON TABLE public.agreements TO jamony_admin;


--
-- Name: TABLE appeals; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.appeals TO jamony_api;
GRANT SELECT ON TABLE public.appeals TO jamony_admin;


--
-- Name: SEQUENCE appeals_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.appeals_id_seq TO jamony_api;


--
-- Name: TABLE auth_fail_events; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE ON TABLE public.auth_fail_events TO jamony_api;


--
-- Name: TABLE chat_messages; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.chat_messages TO jamony_api;


--
-- Name: SEQUENCE chat_messages_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.chat_messages_id_seq TO jamony_api;


--
-- Name: TABLE comment_likes; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.comment_likes TO jamony_api;


--
-- Name: TABLE comment_reports; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.comment_reports TO jamony_api;
GRANT SELECT ON TABLE public.comment_reports TO jamony_admin;


--
-- Name: SEQUENCE comment_reports_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.comment_reports_id_seq TO jamony_api;


--
-- Name: TABLE conversations; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.conversations TO jamony_api;


--
-- Name: SEQUENCE conversations_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.conversations_id_seq TO jamony_api;


--
-- Name: TABLE daily_themes; Type: ACL; Schema: public; Owner: jamony_admin
--

GRANT SELECT ON TABLE public.daily_themes TO jamony_api;


--
-- Name: TABLE energy_audit; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT ON TABLE public.energy_audit TO jamony_api;


--
-- Name: SEQUENCE energy_audit_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.energy_audit_id_seq TO jamony_api;


--
-- Name: TABLE failed_logins; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.failed_logins TO jamony_api;


--
-- Name: TABLE favorites; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.favorites TO jamony_api;


--
-- Name: TABLE feedbacks; Type: ACL; Schema: public; Owner: jamony_admin
--

GRANT INSERT ON TABLE public.feedbacks TO jamony_api;


--
-- Name: SEQUENCE feedbacks_id_seq; Type: ACL; Schema: public; Owner: jamony_admin
--

GRANT USAGE ON SEQUENCE public.feedbacks_id_seq TO jamony_api;


--
-- Name: TABLE follows; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.follows TO jamony_api;


--
-- Name: TABLE messages; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.messages TO jamony_api;


--
-- Name: SEQUENCE messages_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.messages_id_seq TO jamony_api;


--
-- Name: TABLE moderation_logs; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.moderation_logs TO jamony_api;
GRANT SELECT ON TABLE public.moderation_logs TO jamony_admin;


--
-- Name: COLUMN moderation_logs.channel; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(channel) ON TABLE public.moderation_logs TO jamony_admin;


--
-- Name: SEQUENCE moderation_logs_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.moderation_logs_id_seq TO jamony_api;


--
-- Name: TABLE moderation_whitelist; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE ON TABLE public.moderation_whitelist TO jamony_api;
GRANT SELECT ON TABLE public.moderation_whitelist TO jamony_admin;


--
-- Name: TABLE musician_sessions; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.musician_sessions TO jamony_api;
GRANT SELECT ON TABLE public.musician_sessions TO jamony_admin;


--
-- Name: SEQUENCE musician_sessions_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.musician_sessions_id_seq TO jamony_api;


--
-- Name: TABLE notice_comment_likes; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.notice_comment_likes TO jamony_api;


--
-- Name: TABLE notice_comment_reports; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.notice_comment_reports TO jamony_api;
GRANT SELECT ON TABLE public.notice_comment_reports TO jamony_admin;


--
-- Name: SEQUENCE notice_comment_reports_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.notice_comment_reports_id_seq TO jamony_api;


--
-- Name: TABLE notice_comments; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.notice_comments TO jamony_api;
GRANT SELECT ON TABLE public.notice_comments TO jamony_admin;


--
-- Name: SEQUENCE notice_comments_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.notice_comments_id_seq TO jamony_api;


--
-- Name: TABLE notice_reports; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.notice_reports TO jamony_api;
GRANT SELECT ON TABLE public.notice_reports TO jamony_admin;


--
-- Name: SEQUENCE notice_reports_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.notice_reports_id_seq TO jamony_api;


--
-- Name: TABLE notices; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.notices TO jamony_api;
GRANT SELECT ON TABLE public.notices TO jamony_admin;


--
-- Name: SEQUENCE notices_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.notices_id_seq TO jamony_api;


--
-- Name: TABLE notifications; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.notifications TO jamony_api;


--
-- Name: SEQUENCE notifications_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.notifications_id_seq TO jamony_api;


--
-- Name: TABLE recording_sessions; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.recording_sessions TO jamony_api;
GRANT SELECT ON TABLE public.recording_sessions TO jamony_admin;


--
-- Name: SEQUENCE recording_sessions_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON SEQUENCE public.recording_sessions_id_seq TO jamony_api;


--
-- Name: TABLE room_kicked; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.room_kicked TO jamony_api;


--
-- Name: TABLE room_members; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.room_members TO jamony_api;
GRANT SELECT ON TABLE public.room_members TO jamony_admin;


--
-- Name: SEQUENCE room_members_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT USAGE ON SEQUENCE public.room_members_id_seq TO jamony_api;


--
-- Name: TABLE room_scores; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE ON TABLE public.room_scores TO jamony_api;


--
-- Name: SEQUENCE room_scores_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.room_scores_id_seq TO jamony_api;


--
-- Name: TABLE room_visits; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.room_visits TO jamony_api;
GRANT SELECT ON TABLE public.room_visits TO jamony_admin;


--
-- Name: SEQUENCE room_visits_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.room_visits_id_seq TO jamony_api;


--
-- Name: TABLE rooms; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.rooms TO jamony_api;
GRANT SELECT ON TABLE public.rooms TO jamony_admin;


--
-- Name: COLUMN rooms.stream_violation_count; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(stream_violation_count) ON TABLE public.rooms TO jamony_admin;


--
-- Name: SEQUENCE rooms_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT USAGE ON SEQUENCE public.rooms_id_seq TO jamony_api;


--
-- Name: TABLE session_tracks; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.session_tracks TO jamony_api;


--
-- Name: SEQUENCE session_tracks_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON SEQUENCE public.session_tracks_id_seq TO jamony_api;


--
-- Name: TABLE site_config; Type: ACL; Schema: public; Owner: jamony_admin
--

GRANT SELECT ON TABLE public.site_config TO jamony_api;


--
-- Name: TABLE site_stats; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.site_stats TO jamony_api;
GRANT SELECT ON TABLE public.site_stats TO jamony_admin;


--
-- Name: TABLE sms_codes; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sms_codes TO jamony_api;


--
-- Name: TABLE stream_samples; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.stream_samples TO jamony_api;
GRANT SELECT ON TABLE public.stream_samples TO jamony_admin;


--
-- Name: SEQUENCE stream_samples_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.stream_samples_id_seq TO jamony_api;


--
-- Name: TABLE telemetry_events; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT ON TABLE public.telemetry_events TO jamony_api;
GRANT SELECT ON TABLE public.telemetry_events TO jamony_admin;


--
-- Name: TABLE tracks; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.tracks TO jamony_api;
GRANT SELECT ON TABLE public.tracks TO jamony_admin;


--
-- Name: SEQUENCE tracks_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT USAGE ON SEQUENCE public.tracks_id_seq TO jamony_api;


--
-- Name: TABLE user_reports; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.user_reports TO jamony_api;
GRANT SELECT ON TABLE public.user_reports TO jamony_admin;


--
-- Name: SEQUENCE user_reports_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.user_reports_id_seq TO jamony_api;


--
-- Name: TABLE users; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.users TO jamony_api;
GRANT SELECT ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.id; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(id) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.nickname; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(nickname) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.phone; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(phone) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.primary_instrument; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(primary_instrument) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.level; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(level) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.points; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(points) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.works_count; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(works_count) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.jam_count; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(jam_count) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.total_likes; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(total_likes) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.followers_count; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(followers_count) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.created_at; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(created_at) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.gender; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(gender) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.is_system; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(is_system) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.is_seed; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(is_seed) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.last_seen_at; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(last_seen_at) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.restriction; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(restriction) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.restricted_until; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(restricted_until) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.restricted_at; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(restricted_at) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.restricted_count; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(restricted_count) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.demoted_count; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(demoted_count) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.banned_count; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(banned_count) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.demote_cycle_count; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(demote_cycle_count) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.auto_ban_rounds; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(auto_ban_rounds) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.room_violation_present_count; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(room_violation_present_count) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.birthday; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(birthday) ON TABLE public.users TO jamony_admin;


--
-- Name: COLUMN users.birthday_visible; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(birthday_visible) ON TABLE public.users TO jamony_admin;


--
-- Name: SEQUENCE users_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT USAGE ON SEQUENCE public.users_id_seq TO jamony_api;


--
-- Name: TABLE work_authors; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.work_authors TO jamony_api;
GRANT SELECT ON TABLE public.work_authors TO jamony_admin;


--
-- Name: SEQUENCE work_authors_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT USAGE ON SEQUENCE public.work_authors_id_seq TO jamony_api;


--
-- Name: TABLE work_comments; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.work_comments TO jamony_api;
GRANT SELECT ON TABLE public.work_comments TO jamony_admin;


--
-- Name: SEQUENCE work_comments_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.work_comments_id_seq TO jamony_api;


--
-- Name: TABLE work_reports; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,INSERT,UPDATE ON TABLE public.work_reports TO jamony_api;
GRANT SELECT ON TABLE public.work_reports TO jamony_admin;


--
-- Name: SEQUENCE work_reports_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT,USAGE ON SEQUENCE public.work_reports_id_seq TO jamony_api;


--
-- Name: TABLE works; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.works TO jamony_api;
GRANT SELECT ON TABLE public.works TO jamony_admin;


--
-- Name: COLUMN works.audio_review; Type: ACL; Schema: public; Owner: postgres
--

GRANT SELECT(audio_review) ON TABLE public.works TO jamony_admin;


--
-- Name: SEQUENCE works_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT USAGE ON SEQUENCE public.works_id_seq TO jamony_api;


--
-- Name: TABLE works_likes; Type: ACL; Schema: public; Owner: postgres
--

GRANT ALL ON TABLE public.works_likes TO jamony_api;


--
-- Name: SEQUENCE works_likes_id_seq; Type: ACL; Schema: public; Owner: postgres
--

GRANT USAGE ON SEQUENCE public.works_likes_id_seq TO jamony_api;


--
-- PostgreSQL database dump complete
--

\unrestrict jQZ78RtgYJBCewD5FpMjliSXELVb6VSLVaR5PrjD2rjav1iWaockJVhkdb2F0zk

