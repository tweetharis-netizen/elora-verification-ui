-- Migration: 00001_initial_schema.sql
-- Description: Initial production Supabase PostgreSQL schema with RLS policies

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Users Table
CREATE TABLE public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('teacher', 'student', 'parent')),
    full_name TEXT NOT NULL,
    avatar_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Classes Table
CREATE TABLE public.classes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    teacher_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Enrollments Table
CREATE TABLE public.enrollments (
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    PRIMARY KEY (class_id, student_id)
);

-- 4. Assignments Table
CREATE TABLE public.assignments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    prompt_content TEXT,
    due_date TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 5. Telemetry Logs Table
CREATE TABLE public.telemetry_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    student_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
    authenticity_score INTEGER,
    socratic_interlocks INTEGER DEFAULT 0,
    paste_events INTEGER DEFAULT 0,
    status TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 6. Chat Messages Table
CREATE TABLE public.chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 7. Knowledge Nodes Table
CREATE TABLE public.knowledge_nodes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    student_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    subject_concept TEXT NOT NULL,
    firmness_level INTEGER CHECK (firmness_level >= 1 AND firmness_level <= 100),
    unlocked_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 8. Teacher Workflows Table
CREATE TABLE public.teacher_workflows (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    teacher_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    workflow_name TEXT NOT NULL,
    trigger_condition JSONB,
    action_payload JSONB,
    is_active BOOLEAN DEFAULT true NOT NULL
);

-- 9. Breakthrough Events Table
CREATE TABLE public.breakthrough_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    student_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    parent_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    narrative_summary TEXT NOT NULL,
    related_assignment_id UUID REFERENCES public.assignments(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Row Level Security (RLS) Setup

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telemetry_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.breakthrough_events ENABLE ROW LEVEL SECURITY;

-- Basic RLS Policies

-- Users can read their own profile
CREATE POLICY "Users can view own profile" 
ON public.users FOR SELECT 
USING (auth.uid() = id);

-- Users can update their own profile
CREATE POLICY "Users can update own profile" 
ON public.users FOR UPDATE 
USING (auth.uid() = id);

-- Teachers can view classes they created; Students can view classes they are enrolled in
CREATE POLICY "Teachers can manage own classes"
ON public.classes FOR ALL
USING (auth.uid() = teacher_id);

CREATE POLICY "Students can view enrolled classes"
ON public.classes FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.enrollments e 
        WHERE e.class_id = id AND e.student_id = auth.uid()
    )
);

-- Enrollment visibility
CREATE POLICY "Teachers can view enrollments for their classes"
ON public.enrollments FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.classes c 
        WHERE c.id = class_id AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "Students can view their own enrollments"
ON public.enrollments FOR SELECT
USING (auth.uid() = student_id);

-- Assignments
CREATE POLICY "Teachers can manage assignments for their classes"
ON public.assignments FOR ALL
USING (
    EXISTS (
        SELECT 1 FROM public.classes c 
        WHERE c.id = class_id AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "Students can view assignments for enrolled classes"
ON public.assignments FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.enrollments e 
        WHERE e.class_id = assignments.class_id AND e.student_id = auth.uid()
    )
);

-- Telemetry Logs
CREATE POLICY "Students can insert their own telemetry"
ON public.telemetry_logs FOR INSERT
WITH CHECK (auth.uid() = student_id);

CREATE POLICY "Teachers can view telemetry for their assignments"
ON public.telemetry_logs FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.assignments a
        JOIN public.classes c ON a.class_id = c.id
        WHERE a.id = assignment_id AND c.teacher_id = auth.uid()
    )
);

CREATE POLICY "Students can view own telemetry"
ON public.telemetry_logs FOR SELECT
USING (auth.uid() = student_id);

-- Chat Messages
CREATE POLICY "Users can manage their own chat messages"
ON public.chat_messages FOR ALL
USING (auth.uid() = user_id);

-- Knowledge Nodes
CREATE POLICY "Students can view their own knowledge nodes"
ON public.knowledge_nodes FOR SELECT
USING (auth.uid() = student_id);

CREATE POLICY "Teachers can view knowledge nodes of their students"
ON public.knowledge_nodes FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.enrollments e
        JOIN public.classes c ON e.class_id = c.id
        WHERE e.student_id = knowledge_nodes.student_id AND c.teacher_id = auth.uid()
    )
);

-- Teacher Workflows
CREATE POLICY "Teachers can manage their own workflows"
ON public.teacher_workflows FOR ALL
USING (auth.uid() = teacher_id);

-- Breakthrough Events
CREATE POLICY "Parents can view breakthrough events for their children"
ON public.breakthrough_events FOR SELECT
USING (auth.uid() = parent_id);

CREATE POLICY "Students can view their own breakthrough events"
ON public.breakthrough_events FOR SELECT
USING (auth.uid() = student_id);
