export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string
          role: 'teacher' | 'student' | 'parent'
          full_name: string
          avatar_url: string | null
          created_at: string
          timezone?: string | null
          device_hash?: string | null
          last_login_ip?: string | null
        }
        Insert: {
          id: string
          role: 'teacher' | 'student' | 'parent'
          full_name: string
          avatar_url?: string | null
          created_at?: string
          timezone?: string | null
          device_hash?: string | null
          last_login_ip?: string | null
        }
        Update: {
          id?: string
          role?: 'teacher' | 'student' | 'parent'
          full_name?: string
          avatar_url?: string | null
          created_at?: string
          timezone?: string | null
          device_hash?: string | null
          last_login_ip?: string | null
        }
      }
      classes: {
        Row: {
          id: string
          teacher_id: string
          name: string
          subject: string
          created_at: string
        }
        Insert: {
          id?: string
          teacher_id: string
          name: string
          subject: string
          created_at?: string
        }
        Update: {
          id?: string
          teacher_id?: string
          name?: string
          subject?: string
          created_at?: string
        }
      }
      enrollments: {
        Row: {
          class_id: string
          student_id: string
          joined_at: string
        }
        Insert: {
          class_id: string
          student_id: string
          joined_at?: string
        }
        Update: {
          class_id?: string
          student_id?: string
          joined_at?: string
        }
      }
      assignments: {
        Row: {
          id: string
          class_id: string
          title: string
          prompt_content: string | null
          due_date: string | null
          created_at: string
          assignment_type: string | null
          assignment_data: Json | null
        }
        Insert: {
          id?: string
          class_id: string
          title: string
          prompt_content?: string | null
          due_date?: string | null
          created_at?: string
          assignment_type?: string | null
          assignment_data?: Json | null
        }
        Update: {
          id?: string
          class_id?: string
          title?: string
          prompt_content?: string | null
          due_date?: string | null
          created_at?: string
          assignment_type?: string | null
          assignment_data?: Json | null
        }
      }
      telemetry_logs: {
        Row: {
          id: string
          student_id: string
          assignment_id: string
          authenticity_score: number | null
          socratic_interlocks: number
          paste_events: number
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          student_id: string
          assignment_id: string
          authenticity_score?: number | null
          socratic_interlocks?: number
          paste_events?: number
          status: string
          created_at?: string
        }
        Update: {
          id?: string
          student_id?: string
          assignment_id?: string
          authenticity_score?: number | null
          socratic_interlocks?: number
          paste_events?: number
          status?: string
          created_at?: string
        }
      }
      chat_messages: {
        Row: {
          id: string
          user_id: string
          role: 'user' | 'assistant'
          content: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          role: 'user' | 'assistant'
          content: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          role?: 'user' | 'assistant'
          content?: string
          created_at?: string
        }
      }
      student_results: {
        Row: {
          id: string
          assignment_id: string
          student_id: string
          answers: Json
          score: number
          time_to_completion_seconds: number | null
          risk_index_score: number | null
          created_at: string
        }
        Insert: {
          id?: string
          assignment_id: string
          student_id: string
          answers: Json
          score: number
          time_to_completion_seconds?: number | null
          risk_index_score?: number | null
          created_at?: string
        }
        Update: {
          id?: string
          assignment_id?: string
          student_id?: string
          answers?: Json
          score?: number
          time_to_completion_seconds?: number | null
          risk_index_score?: number | null
          created_at?: string
        }
      }
      copilot_audit_logs: {
        Row: {
          id: string
          teacher_id: string
          user_prompt: string
          ai_response: string
          tokens_used: number
          created_at: string
        }
        Insert: {
          id?: string
          teacher_id: string
          user_prompt: string
          ai_response: string
          tokens_used: number
          created_at?: string
        }
        Update: {
          id?: string
          teacher_id?: string
          user_prompt?: string
          ai_response?: string
          tokens_used?: number
          created_at?: string
        }
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
  }
}
