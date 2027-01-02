export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      app_errors: {
        Row: {
          count: number
          created_at: string
          detail: string | null
          id: string
          kind: string
          last_seen_at: string
          message: string
          page: string | null
          user_agent: string | null
          user_email: string | null
          user_id: string | null
          user_role: string | null
        }
        ComputedFields: never
        Insert: {
          count?: number
          created_at?: string
          detail?: string | null
          id?: string
          kind: string
          last_seen_at?: string
          message: string
          page?: string | null
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
          user_role?: string | null
        }
        Update: {
          count?: number
          created_at?: string
          detail?: string | null
          id?: string
          kind?: string
          last_seen_at?: string
          message?: string
          page?: string | null
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
          user_role?: string | null
        }
        Relationships: []
      }
      athlete_events: {
        Row: {
          action: string
          athlete_id: string
          athlete_name: string
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          changes: NonNullable<Json>
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          athlete_id: string
          athlete_name: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          changes?: NonNullable<Json>
          id?: string
        }
        Update: {
          action?: string
          athlete_id?: string
          athlete_name?: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          changes?: NonNullable<Json>
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "athlete_events_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      athletes: {
        Row: {
          bottom_size: string | null
          clubs: string[]
          contact_id: string
          created_at: string
          date_of_birth: string | null
          disciplines: string[]
          id: string
          jersey_colors: string | null
          jersey_name: string | null
          social_handle: string | null
          sponsors: string[]
          status: string
          top_size: string | null
        }
        ComputedFields: never
        Insert: {
          bottom_size?: string | null
          clubs?: string[]
          contact_id: string
          created_at?: string
          date_of_birth?: string | null
          disciplines?: string[]
          id?: string
          jersey_colors?: string | null
          jersey_name?: string | null
          social_handle?: string | null
          sponsors?: string[]
          status?: string
          top_size?: string | null
        }
        Update: {
          bottom_size?: string | null
          clubs?: string[]
          contact_id?: string
          created_at?: string
          date_of_birth?: string | null
          disciplines?: string[]
          id?: string
          jersey_colors?: string | null
          jersey_name?: string | null
          social_handle?: string | null
          sponsors?: string[]
          status?: string
          top_size?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "athletes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: true
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "athletes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: true
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      availability_blocks: {
        Row: {
          created_at: string
          ends_at: string
          id: string
          kind: string
          starts_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_at: string
          id?: string
          kind?: string
          starts_at: string
          user_id?: string
        }
        Update: {
          created_at?: string
          ends_at?: string
          id?: string
          kind?: string
          starts_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_blocks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      bug_reports: {
        Row: {
          app_version: string | null
          closed_at: string | null
          created_at: string
          description: string
          expected: string | null
          fixed_in: string | null
          id: string
          kind: string
          number: number
          page: string | null
          reported_by: string | null
          reporter_name: string | null
          reporter_role: string | null
          resolution: string | null
          screen: string | null
          status: string
          title: string
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          closed_at?: string | null
          created_at?: string
          description: string
          expected?: string | null
          fixed_in?: string | null
          id?: string
          kind?: string
          number?: number
          page?: string | null
          reported_by?: string | null
          reporter_name?: string | null
          reporter_role?: string | null
          resolution?: string | null
          screen?: string | null
          status?: string
          title: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          app_version?: string | null
          closed_at?: string | null
          created_at?: string
          description?: string
          expected?: string | null
          fixed_in?: string | null
          id?: string
          kind?: string
          number?: number
          page?: string | null
          reported_by?: string | null
          reporter_name?: string | null
          reporter_role?: string | null
          resolution?: string | null
          screen?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bug_reports_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      call_contacts: {
        Row: {
          call_id: string
          contact_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          call_id: string
          contact_id: string
          created_at?: string
        }
        Update: {
          call_id?: string
          contact_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "call_contacts_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "call_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      calls: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_name: string | null
          id: string
          project_id: string | null
          scheduled_at: string
          status: string
          summary: string | null
          title: string
          topic: string | null
          transcript: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          id?: string
          project_id?: string | null
          scheduled_at: string
          status?: string
          summary?: string | null
          title: string
          topic?: string | null
          transcript?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          id?: string
          project_id?: string | null
          scheduled_at?: string
          status?: string
          summary?: string | null
          title?: string
          topic?: string | null
          transcript?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calls_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calls_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_items: {
        Row: {
          created_at: string
          id: string
          name: string
          position: number
          price_group_id: string | null
          style_id: string
          catalog_item_order_count: number | null
          catalog_item_pieces: number | null
        }
        ComputedFields: "catalog_item_order_count" | "catalog_item_pieces"
        Insert: {
          created_at?: string
          id?: string
          name: string
          position?: number
          price_group_id?: string | null
          style_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          position?: number
          price_group_id?: string | null
          style_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalog_items_price_group_id_fkey"
            columns: ["price_group_id"]
            isOneToOne: false
            referencedRelation: "price_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "catalog_items_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          city: string | null
          country: string | null
          created_at: string
          email: string | null
          first_name: string
          id: string
          last_name: string
          phone: string | null
          postal_code: string | null
          state: string | null
          whatsapp: boolean
        }
        ComputedFields: never
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          email?: string | null
          first_name: string
          id?: string
          last_name: string
          phone?: string | null
          postal_code?: string | null
          state?: string | null
          whatsapp?: boolean
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          phone?: string | null
          postal_code?: string | null
          state?: string | null
          whatsapp?: boolean
        }
        Relationships: []
      }
      design_files: {
        Row: {
          added_at: string
          added_by: string | null
          added_by_name: string | null
          item_id: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          added_by_name?: string | null
          item_id: string
          task_id?: string | null
        }
        Update: {
          added_at?: string
          added_by?: string | null
          added_by_name?: string | null
          item_id?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "design_files_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_files_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      design_locations: {
        Row: {
          approved_at: string
          approved_by: string | null
          approved_by_name: string | null
          designer_id: string
          folder_id: string
          id: string
          path: string
          removed_at: string | null
          removed_by: string | null
          removed_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string
          approved_by?: string | null
          approved_by_name?: string | null
          designer_id: string
          folder_id: string
          id?: string
          path: string
          removed_at?: string | null
          removed_by?: string | null
          removed_by_name?: string | null
        }
        Update: {
          approved_at?: string
          approved_by?: string | null
          approved_by_name?: string | null
          designer_id?: string
          folder_id?: string
          id?: string
          path?: string
          removed_at?: string | null
          removed_by?: string | null
          removed_by_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "design_locations_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_locations_designer_id_fkey"
            columns: ["designer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_locations_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      design_reviews: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          decided_by_name: string | null
          files: NonNullable<Json>
          id: string
          message: string | null
          note: string | null
          note_edited_at: string | null
          reviewer_id: string | null
          reviewer_name: string | null
          sent_at: string
          sent_by: string | null
          sent_by_name: string | null
          status: string
          task_id: string
          version_folder_id: string
          version_name: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          files: NonNullable<Json>
          id?: string
          message?: string | null
          note?: string | null
          note_edited_at?: string | null
          reviewer_id?: string | null
          reviewer_name?: string | null
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
          status?: string
          task_id: string
          version_folder_id: string
          version_name: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          decided_by_name?: string | null
          files?: NonNullable<Json>
          id?: string
          message?: string | null
          note?: string | null
          note_edited_at?: string | null
          reviewer_id?: string | null
          reviewer_name?: string | null
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
          status?: string
          task_id?: string
          version_folder_id?: string
          version_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "design_reviews_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_reviews_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_reviews_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      design_sends: {
        Row: {
          files: NonNullable<Json>
          id: string
          order_id: string | null
          order_name: string | null
          review_id: string
          sent_at: string
          sent_by: string | null
          sent_by_name: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          files?: NonNullable<Json>
          id?: string
          order_id?: string | null
          order_name?: string | null
          review_id: string
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
          task_id: string
        }
        Update: {
          files?: NonNullable<Json>
          id?: string
          order_id?: string | null
          order_name?: string | null
          review_id?: string
          sent_at?: string
          sent_by?: string | null
          sent_by_name?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "design_sends_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_sends_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_sends_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "design_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_sends_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "design_sends_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      email_outbox: {
        Row: {
          attempts: number
          bug_report_id: string | null
          claimed_at: string | null
          contact_id: string | null
          created_at: string
          event_id: string | null
          id: string
          kind: string
          last_error: string | null
          lead_id: string | null
          meeting_id: string | null
          note_id: string | null
          order_id: string | null
          order_request_id: string | null
          project_id: string | null
          provider_id: string | null
          recipient_email: string | null
          recipient_id: string | null
          recipient_name: string | null
          sample: boolean
          send_after: string
          sent_at: string | null
          social_post_id: string | null
          status: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          bug_report_id?: string | null
          claimed_at?: string | null
          contact_id?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          kind: string
          last_error?: string | null
          lead_id?: string | null
          meeting_id?: string | null
          note_id?: string | null
          order_id?: string | null
          order_request_id?: string | null
          project_id?: string | null
          provider_id?: string | null
          recipient_email?: string | null
          recipient_id?: string | null
          recipient_name?: string | null
          sample?: boolean
          send_after?: string
          sent_at?: string | null
          social_post_id?: string | null
          status?: string
          task_id?: string | null
        }
        Update: {
          attempts?: number
          bug_report_id?: string | null
          claimed_at?: string | null
          contact_id?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          kind?: string
          last_error?: string | null
          lead_id?: string | null
          meeting_id?: string | null
          note_id?: string | null
          order_id?: string | null
          order_request_id?: string | null
          project_id?: string | null
          provider_id?: string | null
          recipient_email?: string | null
          recipient_id?: string | null
          recipient_name?: string | null
          sample?: boolean
          send_after?: string
          sent_at?: string | null
          social_post_id?: string | null
          status?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_outbox_bug_report_id_fkey"
            columns: ["bug_report_id"]
            isOneToOne: false
            referencedRelation: "bug_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meeting_proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_order_request_id_fkey"
            columns: ["order_request_id"]
            isOneToOne: false
            referencedRelation: "order_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_social_post_id_fkey"
            columns: ["social_post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_outbox_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      email_settings: {
        Row: {
          app_url: string
          delay_minutes: number
          disabled_kinds: string[]
          from_address: string
          id: boolean
          mode: string
          paused: boolean
          redirect_to: string | null
        }
        ComputedFields: never
        Insert: {
          app_url?: string
          delay_minutes?: number
          disabled_kinds?: string[]
          from_address?: string
          id?: boolean
          mode?: string
          paused?: boolean
          redirect_to?: string | null
        }
        Update: {
          app_url?: string
          delay_minutes?: number
          disabled_kinds?: string[]
          from_address?: string
          id?: boolean
          mode?: string
          paused?: boolean
          redirect_to?: string | null
        }
        Relationships: []
      }
      event_athletes: {
        Row: {
          athlete_id: string
          created_at: string
          event_id: string
        }
        ComputedFields: never
        Insert: {
          athlete_id: string
          created_at?: string
          event_id: string
        }
        Update: {
          athlete_id?: string
          created_at?: string
          event_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_athletes_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_athletes_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          country: string | null
          created_at: string
          created_by: string | null
          end_date: string | null
          event_date: string
          id: string
          name: string
          state: string | null
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          event_date: string
          id?: string
          name: string
          state?: string | null
        }
        Update: {
          country?: string | null
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          event_date?: string
          id?: string
          name?: string
          state?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      factories: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          city: string | null
          country: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          order_document: string
          postal_code: string | null
          recipient_name: string | null
          recipient_phone: string | null
          state: string | null
          factory_open_order_count: number | null
          factory_order_count: number | null
        }
        ComputedFields: "factory_open_order_count" | "factory_order_count"
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          order_document?: string
          postal_code?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          state?: string | null
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          order_document?: string
          postal_code?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          state?: string | null
        }
        Relationships: []
      }
      factory_contacts: {
        Row: {
          contact_id: string
          created_at: string
          factory_id: string
          is_default: boolean
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          factory_id: string
          is_default?: boolean
        }
        Update: {
          contact_id?: string
          created_at?: string
          factory_id?: string
          is_default?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "factory_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "factory_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "factory_contacts_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
        ]
      }
      files: {
        Row: {
          athlete_id: string | null
          bug_report_id: string | null
          call_id: string | null
          content_type: string
          created_at: string
          design_review_id: string | null
          id: string
          item_id: string | null
          name: string
          note_id: string | null
          old_key: string | null
          path: string
          photo_size: string | null
          size_bytes: number
          social_post_id: string | null
          sort_order: number | null
          task_id: string | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          athlete_id?: string | null
          bug_report_id?: string | null
          call_id?: string | null
          content_type: string
          created_at?: string
          design_review_id?: string | null
          id?: string
          item_id?: string | null
          name: string
          note_id?: string | null
          old_key?: string | null
          path: string
          photo_size?: string | null
          size_bytes: number
          social_post_id?: string | null
          sort_order?: number | null
          task_id?: string | null
          uploaded_by?: string | null
        }
        Update: {
          athlete_id?: string | null
          bug_report_id?: string | null
          call_id?: string | null
          content_type?: string
          created_at?: string
          design_review_id?: string | null
          id?: string
          item_id?: string | null
          name?: string
          note_id?: string | null
          old_key?: string | null
          path?: string
          photo_size?: string | null
          size_bytes?: number
          social_post_id?: string | null
          sort_order?: number | null
          task_id?: string | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "files_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_bug_report_id_fkey"
            columns: ["bug_report_id"]
            isOneToOne: false
            referencedRelation: "bug_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "calls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_design_review_id_fkey"
            columns: ["design_review_id"]
            isOneToOne: false
            referencedRelation: "design_reviews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_social_post_id_fkey"
            columns: ["social_post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "files_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      items: {
        Row: {
          catalog_item_id: string
          created_at: string
          gender: string
          id: string
          item_code: string
          name: string
          price_group_id: string | null
          item_order_count: number | null
          item_pieces: number | null
        }
        ComputedFields: "item_order_count" | "item_pieces"
        Insert: {
          catalog_item_id: string
          created_at?: string
          gender: string
          id?: string
          item_code: string
          name: string
          price_group_id?: string | null
        }
        Update: {
          catalog_item_id?: string
          created_at?: string
          gender?: string
          id?: string
          item_code?: string
          name?: string
          price_group_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "items_catalog_item_id_fkey"
            columns: ["catalog_item_id"]
            isOneToOne: false
            referencedRelation: "catalog_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "items_price_group_id_fkey"
            columns: ["price_group_id"]
            isOneToOne: false
            referencedRelation: "price_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      labels: {
        Row: {
          color: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          purpose: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          purpose?: string | null
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          purpose?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "labels_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          country: string | null
          created_at: string
          email: string | null
          first_name: string
          id: string
          last_name: string
          notes: string | null
          organization_name: string | null
          phone: string | null
          source: string | null
          state: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          email?: string | null
          first_name: string
          id?: string
          last_name: string
          notes?: string | null
          organization_name?: string | null
          phone?: string | null
          source?: string | null
          state?: string | null
          status?: string
        }
        Update: {
          country?: string | null
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          notes?: string | null
          organization_name?: string | null
          phone?: string | null
          source?: string | null
          state?: string | null
          status?: string
        }
        Relationships: []
      }
      meeting_people: {
        Row: {
          answer: string
          answered_at: string | null
          meeting_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer?: string
          answered_at?: string | null
          meeting_id: string
          user_id: string
        }
        Update: {
          answer?: string
          answered_at?: string | null
          meeting_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_people_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meeting_proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_people_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_proposals: {
        Row: {
          call_link: string | null
          cancelled_by: string | null
          created_at: string
          ends_at: string
          id: string
          kind: string
          note: string | null
          place: string | null
          proposed_by: string
          sequence: number
          starts_at: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          call_link?: string | null
          cancelled_by?: string | null
          created_at?: string
          ends_at: string
          id?: string
          kind?: string
          note?: string | null
          place?: string | null
          proposed_by?: string
          sequence?: number
          starts_at: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          call_link?: string | null
          cancelled_by?: string | null
          created_at?: string
          ends_at?: string
          id?: string
          kind?: string
          note?: string | null
          place?: string | null
          proposed_by?: string
          sequence?: number
          starts_at?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_proposals_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_proposals_proposed_by_fkey"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      note_dismissals: {
        Row: {
          dismissed_at: string
          note_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          dismissed_at?: string
          note_id: string
          user_id?: string
        }
        Update: {
          dismissed_at?: string
          note_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_dismissals_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_dismissals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      note_mentions: {
        Row: {
          created_at: string
          done_at: string | null
          mentioned_name: string
          note_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done_at?: string | null
          mentioned_name: string
          note_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          done_at?: string | null
          mentioned_name?: string
          note_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "note_mentions_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_mentions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          admins_only: boolean
          athlete_id: string | null
          author_name: string | null
          body: string
          bug_report_id: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          factory_id: string | null
          from_factory: boolean
          id: string
          lead_id: string | null
          order_id: string | null
          organization_id: string | null
          project_id: string | null
          social_post_id: string | null
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          admins_only?: boolean
          athlete_id?: string | null
          author_name?: string | null
          body: string
          bug_report_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          factory_id?: string | null
          from_factory?: boolean
          id?: string
          lead_id?: string | null
          order_id?: string | null
          organization_id?: string | null
          project_id?: string | null
          social_post_id?: string | null
          task_id?: string | null
        }
        Update: {
          admins_only?: boolean
          athlete_id?: string | null
          author_name?: string | null
          body?: string
          bug_report_id?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          factory_id?: string | null
          from_factory?: boolean
          id?: string
          lead_id?: string | null
          order_id?: string | null
          organization_id?: string | null
          project_id?: string | null
          social_post_id?: string | null
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notes_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_bug_report_id_fkey"
            columns: ["bug_report_id"]
            isOneToOne: false
            referencedRelation: "bug_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_social_post_id_fkey"
            columns: ["social_post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      order_approvals: {
        Row: {
          approved_at: string
          approved_by: string | null
          approved_by_name: string | null
          file_name: string
          item_id: string
          order_id: string
          step: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string
          approved_by?: string | null
          approved_by_name?: string | null
          file_name: string
          item_id: string
          order_id: string
          step: string
        }
        Update: {
          approved_at?: string
          approved_by?: string | null
          approved_by_name?: string | null
          file_name?: string
          item_id?: string
          order_id?: string
          step?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_approvals_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_approvals_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_approvals_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_events: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          changes: NonNullable<Json>
          id: string
          margen_order_id: string
          order_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          changes?: NonNullable<Json>
          id?: string
          margen_order_id: string
          order_id: string
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          changes?: NonNullable<Json>
          id?: string
          margen_order_id?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_events_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      order_file_events: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          id: string
          item_id: string
          name: string
          order_id: string
          part: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          id?: string
          item_id: string
          name: string
          order_id: string
          part: string
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          id?: string
          item_id?: string
          name?: string
          order_id?: string
          part?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_file_events_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_file_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_file_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          custom_name: string | null
          id: string
          item_id: string
          order_id: string
          quantity: number
          size: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custom_name?: string | null
          id?: string
          item_id: string
          order_id: string
          quantity: number
          size: string
        }
        Update: {
          created_at?: string
          custom_name?: string | null
          id?: string
          item_id?: string
          order_id?: string
          quantity?: number
          size?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_prices: {
        Row: {
          currency: string
          design_fee: number | null
          discount: number | null
          discount_amount: number | null
          discount_percent: number | null
          discount_reason: string | null
          order_id: string
          priced_at: string | null
          quote: Json | null
          shipping_cost: number | null
          subtotal: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          currency?: string
          design_fee?: number | null
          discount?: never
          discount_amount?: number | null
          discount_percent?: number | null
          discount_reason?: string | null
          order_id: string
          priced_at?: string | null
          quote?: Json | null
          shipping_cost?: number | null
          subtotal?: number | null
          updated_at?: string
        }
        Update: {
          currency?: string
          design_fee?: number | null
          discount?: never
          discount_amount?: number | null
          discount_percent?: number | null
          discount_reason?: string | null
          order_id?: string
          priced_at?: string | null
          quote?: Json | null
          shipping_cost?: number | null
          subtotal?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_prices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "order_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_prices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_request_lines: {
        Row: {
          custom_name: string | null
          id: string
          item_id: string
          quantity: number
          request_id: string
          size: string
        }
        ComputedFields: never
        Insert: {
          custom_name?: string | null
          id?: string
          item_id: string
          quantity: number
          request_id: string
          size: string
        }
        Update: {
          custom_name?: string | null
          id?: string
          item_id?: string
          quantity?: number
          request_id?: string
          size?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_request_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_request_lines_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "order_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      order_requests: {
        Row: {
          addon_ids: string[]
          contact_name: string
          created_at: string
          currency: string
          email: string
          event_id: string | null
          file_name: string | null
          id: string
          needed_by: string | null
          notes: string | null
          order_id: string | null
          organization_name: string
          phone: string | null
          quote: Json | null
          race_date: string | null
          race_name: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          addon_ids?: string[]
          contact_name: string
          created_at?: string
          currency?: string
          email: string
          event_id?: string | null
          file_name?: string | null
          id?: string
          needed_by?: string | null
          notes?: string | null
          order_id?: string | null
          organization_name: string
          phone?: string | null
          quote?: Json | null
          race_date?: string | null
          race_name?: string | null
          status?: string
        }
        Update: {
          addon_ids?: string[]
          contact_name?: string
          created_at?: string
          currency?: string
          email?: string
          event_id?: string | null
          file_name?: string | null
          id?: string
          needed_by?: string | null
          notes?: string | null
          order_id?: string | null
          organization_name?: string
          phone?: string | null
          quote?: Json | null
          race_date?: string | null
          race_name?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_requests_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          actual_ship_date: string | null
          addon_ids: string[]
          archived_at: string | null
          created_at: string
          delivery_address_line1: string | null
          delivery_address_line2: string | null
          delivery_city: string | null
          delivery_country: string | null
          delivery_from_organization: boolean
          delivery_name: string | null
          delivery_note: string | null
          delivery_phone: string | null
          delivery_postal_code: string | null
          delivery_state: string | null
          estimated_ship_date: string | null
          event_id: string | null
          factory_id: string | null
          factory_order_id: string | null
          id: string
          margen_order_id: string
          needed_by: string | null
          onedrive_folder_id: string | null
          onedrive_path: string | null
          order_status: string
          organization_id: string | null
          organization_name: string | null
          pieces: number
          race_date: string | null
          race_name: string | null
          sent_to_factory_at: string | null
          shipping_method: string | null
          tracking_number: string | null
          order_has_contact_email: boolean | null
        }
        ComputedFields: "order_has_contact_email"
        Insert: {
          actual_ship_date?: string | null
          addon_ids?: string[]
          archived_at?: string | null
          created_at?: string
          delivery_address_line1?: string | null
          delivery_address_line2?: string | null
          delivery_city?: string | null
          delivery_country?: string | null
          delivery_from_organization?: boolean
          delivery_name?: string | null
          delivery_note?: string | null
          delivery_phone?: string | null
          delivery_postal_code?: string | null
          delivery_state?: string | null
          estimated_ship_date?: string | null
          event_id?: string | null
          factory_id?: string | null
          factory_order_id?: string | null
          id?: string
          margen_order_id: string
          needed_by?: string | null
          onedrive_folder_id?: string | null
          onedrive_path?: string | null
          order_status?: string
          organization_id?: string | null
          organization_name?: string | null
          pieces?: number
          race_date?: string | null
          race_name?: string | null
          sent_to_factory_at?: string | null
          shipping_method?: string | null
          tracking_number?: string | null
        }
        Update: {
          actual_ship_date?: string | null
          addon_ids?: string[]
          archived_at?: string | null
          created_at?: string
          delivery_address_line1?: string | null
          delivery_address_line2?: string | null
          delivery_city?: string | null
          delivery_country?: string | null
          delivery_from_organization?: boolean
          delivery_name?: string | null
          delivery_note?: string | null
          delivery_phone?: string | null
          delivery_postal_code?: string | null
          delivery_state?: string | null
          estimated_ship_date?: string | null
          event_id?: string | null
          factory_id?: string | null
          factory_order_id?: string | null
          id?: string
          margen_order_id?: string
          needed_by?: string | null
          onedrive_folder_id?: string | null
          onedrive_path?: string | null
          order_status?: string
          organization_id?: string | null
          organization_name?: string | null
          pieces?: number
          race_date?: string | null
          race_name?: string | null
          sent_to_factory_at?: string | null
          shipping_method?: string | null
          tracking_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_contacts: {
        Row: {
          contact_id: string
          created_at: string
          is_default: boolean
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          contact_id: string
          created_at?: string
          is_default?: boolean
          organization_id: string
        }
        Update: {
          contact_id?: string
          created_at?: string
          is_default?: boolean
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_contacts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_contacts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          city: string | null
          country: string | null
          created_at: string
          currency: string
          id: string
          name: string
          onedrive_path: string | null
          postal_code: string | null
          recipient_name: string | null
          recipient_phone: string | null
          ship_to_contact_id: string | null
          state: string | null
          organization_account_count: number | null
          organization_open_order_count: number | null
          organization_order_count: number | null
        }
        ComputedFields:
          | "organization_account_count"
          | "organization_open_order_count"
          | "organization_order_count"
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          currency?: string
          id?: string
          name: string
          onedrive_path?: string | null
          postal_code?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          ship_to_contact_id?: string | null
          state?: string | null
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          currency?: string
          id?: string
          name?: string
          onedrive_path?: string | null
          postal_code?: string | null
          recipient_name?: string | null
          recipient_phone?: string | null
          ship_to_contact_id?: string | null
          state?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organizations_ship_to_contact_id_fkey"
            columns: ["ship_to_contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizations_ship_to_contact_id_fkey"
            columns: ["ship_to_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      price_events: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          changes: NonNullable<Json>
          id: string
          kind: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          changes?: NonNullable<Json>
          id?: string
          kind: string
          subject: string
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          changes?: NonNullable<Json>
          id?: string
          kind?: string
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_events_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      price_extras: {
        Row: {
          code: string
          label: string
          per_order: boolean
          unit_price: number
          unit_price_hkd: number | null
        }
        ComputedFields: never
        Insert: {
          code: string
          label: string
          per_order?: boolean
          unit_price: number
          unit_price_hkd?: number | null
        }
        Update: {
          code?: string
          label?: string
          per_order?: boolean
          unit_price?: number
          unit_price_hkd?: number | null
        }
        Relationships: []
      }
      price_groups: {
        Row: {
          created_at: string
          id: string
          min_quantity: number
          name: string
          number: number
          position: number
          style_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          min_quantity?: number
          name: string
          number: number
          position?: number
          style_id: string
        }
        Update: {
          created_at?: string
          id?: string
          min_quantity?: number
          name?: string
          number?: number
          position?: number
          style_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_groups_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      price_tiers: {
        Row: {
          id: string
          min_quantity: number
          price_group_id: string
          style_tier_id: string
          unit_price: number
          unit_price_hkd: number | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          min_quantity: number
          price_group_id: string
          style_tier_id: string
          unit_price: number
          unit_price_hkd?: number | null
        }
        Update: {
          id?: string
          min_quantity?: number
          price_group_id?: string
          style_tier_id?: string
          unit_price?: number
          unit_price_hkd?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "price_tiers_price_group_id_fkey"
            columns: ["price_group_id"]
            isOneToOne: false
            referencedRelation: "price_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_tiers_style_tier_id_fkey"
            columns: ["style_tier_id"]
            isOneToOne: false
            referencedRelation: "style_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          athlete_id: string | null
          automation: boolean
          contact_id: string | null
          created_at: string
          dashboard_layout: Json | null
          disabled_at: string | null
          email: string | null
          factory_id: string | null
          first_name: string | null
          id: string
          last_name: string | null
          must_change_password: boolean
          muted_email_kinds: string[]
          organization_id: string | null
          role: string
          time_zone: string | null
          works_for: string | null
        }
        ComputedFields: never
        Insert: {
          athlete_id?: string | null
          automation?: boolean
          contact_id?: string | null
          created_at?: string
          dashboard_layout?: Json | null
          disabled_at?: string | null
          email?: string | null
          factory_id?: string | null
          first_name?: string | null
          id: string
          last_name?: string | null
          must_change_password?: boolean
          muted_email_kinds?: string[]
          organization_id?: string | null
          role?: string
          time_zone?: string | null
          works_for?: string | null
        }
        Update: {
          athlete_id?: string | null
          automation?: boolean
          contact_id?: string | null
          created_at?: string
          dashboard_layout?: Json | null
          disabled_at?: string | null
          email?: string | null
          factory_id?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          must_change_password?: boolean
          muted_email_kinds?: string[]
          organization_id?: string | null
          role?: string
          time_zone?: string | null
          works_for?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_athlete_id_fkey"
            columns: ["athlete_id"]
            isOneToOne: false
            referencedRelation: "athletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contact_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_works_for_fkey"
            columns: ["works_for"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_delegates: {
        Row: {
          added_at: string
          project_id: string
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          project_id: string
          user_id: string
          user_name?: string | null
        }
        Update: {
          added_at?: string
          project_id?: string
          user_id?: string
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_delegates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_delegates_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_labels: {
        Row: {
          label_id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          label_id: string
          project_id: string
        }
        Update: {
          label_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_labels_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "labels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_labels_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          admins_only: boolean
          created_at: string
          created_by: string | null
          created_by_name: string | null
          description: string | null
          due_date: string | null
          factory_id: string | null
          id: string
          name: string
          owner_id: string | null
          owner_name: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admins_only?: boolean
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description?: string | null
          due_date?: string | null
          factory_id?: string | null
          id?: string
          name: string
          owner_id?: string | null
          owner_name?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          admins_only?: boolean
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description?: string | null
          due_date?: string | null
          factory_id?: string | null
          id?: string
          name?: string
          owner_id?: string | null
          owner_name?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      record_events: {
        Row: {
          action: string
          admins_only: boolean
          bug_report_id: string | null
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          changes: NonNullable<Json>
          id: string
          lead_id: string | null
          project_id: string | null
          social_post_id: string | null
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admins_only?: boolean
          bug_report_id?: string | null
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          changes?: NonNullable<Json>
          id?: string
          lead_id?: string | null
          project_id?: string | null
          social_post_id?: string | null
          task_id?: string | null
        }
        Update: {
          action?: string
          admins_only?: boolean
          bug_report_id?: string | null
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          changes?: NonNullable<Json>
          id?: string
          lead_id?: string | null
          project_id?: string | null
          social_post_id?: string | null
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "record_events_bug_report_id_fkey"
            columns: ["bug_report_id"]
            isOneToOne: false
            referencedRelation: "bug_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "record_events_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "record_events_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "record_events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "record_events_social_post_id_fkey"
            columns: ["social_post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "record_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      scrapbooks: {
        Row: {
          body: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          body?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scrapbooks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      social_posts: {
        Row: {
          caption: string | null
          category: string
          created_at: string
          created_by: string | null
          created_by_name: string | null
          hashtags: string | null
          id: string
          internal_notes: string | null
          mentions: string | null
          option: string
          posted_at: string | null
          posted_link: string | null
          product_link: string | null
          product_name: string | null
          ratio: string
          slot_id: string
          status: string
          title: string
          type: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          category: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          hashtags?: string | null
          id?: string
          internal_notes?: string | null
          mentions?: string | null
          option: string
          posted_at?: string | null
          posted_link?: string | null
          product_link?: string | null
          product_name?: string | null
          ratio?: string
          slot_id: string
          status?: string
          title: string
          type?: string
          updated_at?: string
          version?: number
        }
        Update: {
          caption?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          hashtags?: string | null
          id?: string
          internal_notes?: string | null
          mentions?: string | null
          option?: string
          posted_at?: string | null
          posted_link?: string | null
          product_link?: string | null
          product_name?: string | null
          ratio?: string
          slot_id?: string
          status?: string
          title?: string
          type?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "social_posts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_posts_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "social_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      social_reactions: {
        Row: {
          created_at: string
          post_id: string
          reaction: string
          user_id: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          reaction: string
          user_id: string
          user_name?: string | null
        }
        Update: {
          created_at?: string
          post_id?: string
          reaction?: string
          user_id?: string
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_reactions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      social_slots: {
        Row: {
          created_at: string
          created_by: string | null
          event_id: string | null
          id: string
          post_date: string
          post_time: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          event_id?: string | null
          id?: string
          post_date: string
          post_time?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          event_id?: string | null
          id?: string
          post_date?: string
          post_time?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_slots_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_slots_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      status_colors: {
        Row: {
          background: string
          kind: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          background: string
          kind: string
          status: string
          updated_at?: string
        }
        Update: {
          background?: string
          kind?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      style_addons: {
        Row: {
          charge: string
          created_at: string
          id: string
          label: string
          position: number
          style_id: string
          unit_price: number
          unit_price_hkd: number | null
        }
        ComputedFields: never
        Insert: {
          charge?: string
          created_at?: string
          id?: string
          label: string
          position?: number
          style_id: string
          unit_price: number
          unit_price_hkd?: number | null
        }
        Update: {
          charge?: string
          created_at?: string
          id?: string
          label?: string
          position?: number
          style_id?: string
          unit_price?: number
          unit_price_hkd?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "style_addons_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      style_tiers: {
        Row: {
          id: string
          min_quantity: number
          style_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          min_quantity: number
          style_id: string
        }
        Update: {
          id?: string
          min_quantity?: number
          style_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "style_tiers_style_id_fkey"
            columns: ["style_id"]
            isOneToOne: false
            referencedRelation: "styles"
            referencedColumns: ["id"]
          },
        ]
      }
      styles: {
        Row: {
          created_at: string
          id: string
          min_quantity: number
          name: string
          position: number
          sizes: string[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          min_quantity?: number
          name: string
          position?: number
          sizes?: string[]
        }
        Update: {
          created_at?: string
          id?: string
          min_quantity?: number
          name?: string
          position?: number
          sizes?: string[]
        }
        Relationships: []
      }
      task_designs: {
        Row: {
          designer_id: string | null
          designer_name: string | null
          folder_id: string | null
          location_id: string | null
          path: string | null
          reviewer_id: string | null
          reviewer_name: string | null
          state: string | null
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          designer_id?: string | null
          designer_name?: string | null
          folder_id?: string | null
          location_id?: string | null
          path?: string | null
          reviewer_id?: string | null
          reviewer_name?: string | null
          state?: string | null
          task_id: string
          updated_at?: string
        }
        Update: {
          designer_id?: string | null
          designer_name?: string | null
          folder_id?: string | null
          location_id?: string | null
          path?: string | null
          reviewer_id?: string | null
          reviewer_name?: string | null
          state?: string | null
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_designs_designer_id_fkey"
            columns: ["designer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_designs_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "design_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_designs_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_designs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_labels: {
        Row: {
          label_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          label_id: string
          task_id: string
        }
        Update: {
          label_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_labels_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "labels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_labels_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assignee_id: string | null
          assignee_name: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          created_by_name: string | null
          description: string | null
          due_date: string | null
          id: string
          number: number
          order_id: string | null
          project_id: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          assignee_name?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          number?: number
          order_id?: string | null
          project_id?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          assignee_name?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          number?: number
          order_id?: string | null
          project_id?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_messages: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          created_by_name: string | null
          read_at: string | null
          show_until: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          read_at?: string | null
          show_until?: string | null
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          read_at?: string | null
          show_until?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_messages_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_presence: {
        Row: {
          last_seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_presence_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      view_as_sessions: {
        Row: {
          expires_at: string
          id: string
          session_id: string
          started_at: string
          stopped_at: string | null
          target_id: string | null
          target_name: string | null
          target_role: string | null
          viewer_id: string | null
          viewer_name: string | null
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          id?: string
          session_id: string
          started_at?: string
          stopped_at?: string | null
          target_id?: string | null
          target_name?: string | null
          target_role?: string | null
          viewer_id?: string | null
          viewer_name?: string | null
        }
        Update: {
          expires_at?: string
          id?: string
          session_id?: string
          started_at?: string
          stopped_at?: string | null
          target_id?: string | null
          target_name?: string | null
          target_role?: string | null
          viewer_id?: string | null
          viewer_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "view_as_sessions_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "view_as_sessions_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      contact_list: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          city: string | null
          country: string | null
          created_at: string | null
          email: string | null
          first_name: string | null
          has_factory: boolean | null
          has_organization: boolean | null
          id: string | null
          is_athlete: boolean | null
          last_name: string | null
          phone: string | null
          postal_code: string | null
          search_text: string | null
          sort_country: string | null
          sort_email: string | null
          sort_first_name: string | null
          sort_last_name: string | null
          sort_linked: string | null
          sort_location: string | null
          state: string | null
          whatsapp: boolean | null
        }
        ComputedFields: never
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          country?: string | null
          created_at?: string | null
          email?: string | null
          first_name?: string | null
          has_factory?: never
          has_organization?: never
          id?: string | null
          is_athlete?: never
          last_name?: string | null
          phone?: string | null
          postal_code?: string | null
          search_text?: never
          sort_country?: never
          sort_email?: never
          sort_first_name?: never
          sort_last_name?: never
          sort_linked?: never
          sort_location?: never
          state?: string | null
          whatsapp?: boolean | null
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          country?: string | null
          created_at?: string | null
          email?: string | null
          first_name?: string | null
          has_factory?: never
          has_organization?: never
          id?: string | null
          is_athlete?: never
          last_name?: string | null
          phone?: string | null
          postal_code?: string | null
          search_text?: never
          sort_country?: never
          sort_email?: never
          sort_first_name?: never
          sort_last_name?: never
          sort_linked?: never
          sort_location?: never
          state?: string | null
          whatsapp?: boolean | null
        }
        Relationships: []
      }
      order_list: {
        Row: {
          actual_ship_date: string | null
          addon_ids: string[] | null
          archived_at: string | null
          created_at: string | null
          delivery_address_line1: string | null
          delivery_city: string | null
          delivery_country: string | null
          delivery_name: string | null
          delivery_phone: string | null
          estimated_ship_date: string | null
          factory_id: string | null
          factory_order_id: string | null
          id: string | null
          margen_order_id: string | null
          order_has_contact_email: boolean | null
          order_status: string | null
          organization_id: string | null
          organization_name: string | null
          pieces: number | null
          search_text: string | null
          shipping_method: string | null
          sort_factory: string | null
          sort_factory_order: string | null
          sort_id: string | null
          sort_organization: string | null
          sort_status: number | null
          tracking_number: string | null
        }
        ComputedFields: never
        Insert: {
          actual_ship_date?: string | null
          addon_ids?: string[] | null
          archived_at?: string | null
          created_at?: string | null
          delivery_address_line1?: string | null
          delivery_city?: string | null
          delivery_country?: string | null
          delivery_name?: string | null
          delivery_phone?: string | null
          estimated_ship_date?: string | null
          factory_id?: string | null
          factory_order_id?: string | null
          id?: string | null
          margen_order_id?: string | null
          order_has_contact_email?: never
          order_status?: string | null
          organization_id?: string | null
          organization_name?: string | null
          pieces?: number | null
          search_text?: never
          shipping_method?: string | null
          sort_factory?: never
          sort_factory_order?: never
          sort_id?: never
          sort_organization?: never
          sort_status?: never
          tracking_number?: string | null
        }
        Update: {
          actual_ship_date?: string | null
          addon_ids?: string[] | null
          archived_at?: string | null
          created_at?: string | null
          delivery_address_line1?: string | null
          delivery_city?: string | null
          delivery_country?: string | null
          delivery_name?: string | null
          delivery_phone?: string | null
          estimated_ship_date?: string | null
          factory_id?: string | null
          factory_order_id?: string | null
          id?: string | null
          margen_order_id?: string | null
          order_has_contact_email?: never
          order_status?: string | null
          organization_id?: string | null
          organization_name?: string | null
          pieces?: number | null
          search_text?: never
          shipping_method?: string | null
          sort_factory?: never
          sort_factory_order?: never
          sort_id?: never
          sort_organization?: never
          sort_status?: never
          tracking_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_call_contact: {
        Args: {
          call_id: string
          owner_id?: string
          owner_kind?: string
          person: Json
        }
        Returns: string
      }
      add_factory: {
        Args: {
          address: Json
          country: string
          description: string
          name: string
          person: Json
        }
        Returns: Json
      }
      add_factory_person: {
        Args: {
          email: string
          factory_id: string
          first_name: string
          last_name: string
          phone: string
        }
        Returns: string
      }
      add_my_contact: {
        Args: {
          email?: string
          first_name: string
          last_name: string
          organization?: string
        }
        Returns: string
      }
      add_organization: {
        Args: { address: Json; name: string; person: Json }
        Returns: Json
      }
      add_organization_person: {
        Args: {
          email: string
          first_name: string
          last_name: string
          organization_id: string
          phone: string
        }
        Returns: string
      }
      add_task_note: {
        Args: { p_body: string; p_pictures: string[]; p_task: string }
        Returns: string
      }
      addon_names: {
        Args: Record<PropertyKey, never>
        Returns: {
          charge: string
          id: string
          label: string
          position: number
          style: string
          style_id: string
        }[]
      }
      answer_meeting: {
        Args: { answer: string; meeting_id: string }
        Returns: undefined
      }
      approve_order_files: {
        Args: { item_ids: string[]; order_id: string; step: string }
        Returns: undefined
      }
      ask_design_changes: {
        Args: { p_note: string; p_pictures: string[]; p_review: string }
        Returns: undefined
      }
      call_link_owners: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          kind: string
          name: string
        }[]
      }
      can_change_athlete_photo: { Args: { athlete: string }; Returns: boolean }
      cancel_meeting: { Args: { meeting_id: string }; Returns: undefined }
      catalog_item_order_count: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["catalog_items"]["Row"],
            Database["public"]["Tables"]["catalog_items"]["ComputedFields"]
          >
        }
        Returns: number
      }
      catalog_item_pieces: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["catalog_items"]["Row"],
            Database["public"]["Tables"]["catalog_items"]["ComputedFields"]
          >
        }
        Returns: number
      }
      check_view_as_request: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      choose_social_posts: {
        Args: { slot_id: string; versions: number[]; winners: string[] }
        Returns: undefined
      }
      claim_due_emails: {
        Args: { batch?: number; secret: string }
        Returns: Json
      }
      close_design_task: {
        Args: { p_reason: string; p_task: string }
        Returns: undefined
      }
      contact_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          first_name: string
          id: string
          last_name: string
          linked: string[]
          phone: string
        }[]
      }
      contact_places: {
        Args: Record<PropertyKey, never>
        Returns: {
          contacts: number
          country: string
          state: string
        }[]
      }
      convert_order_request: {
        Args: {
          margen_order_id: string
          organization_id?: string
          request_id: string
        }
        Returns: string
      }
      create_order: {
        Args: {
          addon_ids?: string[]
          event_id?: string
          lines?: Json
          margen_order_id: string
          needed_by?: string
          note?: string
          organization_id?: string
        }
        Returns: string
      }
      decide_design_review: {
        Args: { p_decision: string; p_note?: string; p_review: string }
        Returns: undefined
      }
      delete_social_post: { Args: { post_id: string }; Returns: undefined }
      design_access: { Args: { p_task: string }; Returns: Json }
      edit_design_review_note: {
        Args: { p_note: string; p_remove?: string[]; p_review: string }
        Returns: undefined
      }
      event_going: {
        Args: Record<PropertyKey, never>
        Returns: {
          athlete_id: string
          event_id: string
          first_name: string
          home: string
          last_name: string
          small_photo_id: string
        }[]
      }
      factory_open_order_count: {
        Args: {
          f: Omit<
            Database["public"]["Tables"]["factories"]["Row"],
            Database["public"]["Tables"]["factories"]["ComputedFields"]
          >
        }
        Returns: number
      }
      factory_order_count: {
        Args: {
          f: Omit<
            Database["public"]["Tables"]["factories"]["Row"],
            Database["public"]["Tables"]["factories"]["ComputedFields"]
          >
        }
        Returns: number
      }
      factory_order_counts: { Args: { factory: string }; Returns: Json }
      file_moved: { Args: { file_id: string }; Returns: undefined }
      files_to_move: {
        Args: { how_many: number }
        Returns: {
          content_type: string
          id: string
          old_key: string
          path: string
        }[]
      }
      finish_email: {
        Args: {
          email_id: string
          error: string
          provider_id: string
          secret: string
        }
        Returns: undefined
      }
      forget_removed_files: { Args: { done: string[] }; Returns: undefined }
      going_photo_paths: {
        Args: { ids: string[] }
        Returns: {
          id: string
          path: string
        }[]
      }
      item_order_count: {
        Args: {
          i: Omit<
            Database["public"]["Tables"]["items"]["Row"],
            Database["public"]["Tables"]["items"]["ComputedFields"]
          >
        }
        Returns: number
      }
      item_pieces: {
        Args: {
          i: Omit<
            Database["public"]["Tables"]["items"]["Row"],
            Database["public"]["Tables"]["items"]["ComputedFields"]
          >
        }
        Returns: number
      }
      keep_last_sign_in: {
        Args: { was: string; who: string }
        Returns: undefined
      }
      log_app_error: {
        Args: {
          detail: string
          kind: string
          message: string
          page: string
          user_agent: string
        }
        Returns: undefined
      }
      meeting_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          first_name: string
          id: string
          last_name: string
          role: string
        }[]
      }
      mention_done: { Args: { note_id: string }; Returns: undefined }
      mention_in_note: {
        Args: { note_id: string; people: string[] }
        Returns: number
      }
      mentionable_people: {
        Args: { admins_only?: boolean; subject: string; subject_id: string }
        Returns: {
          id: string
          name: string
          role: string
        }[]
      }
      my_order_counts: { Args: Record<PropertyKey, never>; Returns: Json }
      note_presence: { Args: Record<PropertyKey, never>; Returns: undefined }
      order_approvals_state: { Args: { order_id: string }; Returns: Json }
      order_entry_items: {
        Args: Record<PropertyKey, never>
        Returns: {
          catalog_item_id: string
          gender: string
          id: string
          image_id: string
          item_code: string
          item_name: string
          item_position: number
          name: string
          price_group_id: string
          style_name: string
          style_position: number
          style_sizes: string[]
        }[]
      }
      order_has_contact_email: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["orders"]["Row"],
            Database["public"]["Tables"]["orders"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      order_social_files: {
        Args: { file_ids: string[]; post_id: string }
        Returns: undefined
      }
      organization_account_count: {
        Args: {
          org: Omit<
            Database["public"]["Tables"]["organizations"]["Row"],
            Database["public"]["Tables"]["organizations"]["ComputedFields"]
          >
        }
        Returns: number
      }
      organization_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_count: number
          open_order_count: number
          order_count: number
          organization_id: string
        }[]
      }
      organization_open_order_count: {
        Args: {
          org: Omit<
            Database["public"]["Tables"]["organizations"]["Row"],
            Database["public"]["Tables"]["organizations"]["ComputedFields"]
          >
        }
        Returns: number
      }
      organization_order_count: {
        Args: {
          org: Omit<
            Database["public"]["Tables"]["organizations"]["Row"],
            Database["public"]["Tables"]["organizations"]["ComputedFields"]
          >
        }
        Returns: number
      }
      password_changed: { Args: Record<PropertyKey, never>; Returns: undefined }
      price_order: { Args: { order_id: string }; Returns: undefined }
      project_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          automation: boolean
          email: string
          factory_id: string
          factory_name: string
          first_name: string
          id: string
          last_name: string
          role: string
        }[]
      }
      propose_meeting: {
        Args: {
          call_link: string
          ends_at: string
          kind: string
          note: string
          people: string[]
          place: string
          starts_at: string
          title: string
        }
        Returns: string
      }
      react_to_social_post: {
        Args: { post_id: string; reaction?: string }
        Returns: undefined
      }
      read_my_message: { Args: Record<PropertyKey, never>; Returns: undefined }
      record_design_send: {
        Args: { p_files?: Json; p_order?: string; p_review: string }
        Returns: undefined
      }
      remove_athlete_photo: { Args: { athlete: string }; Returns: undefined }
      remove_design_location: {
        Args: { p_location: string }
        Returns: undefined
      }
      save_athlete: {
        Args: {
          athlete_id: string
          contact_id?: string
          person: Json
          profile: Json
        }
        Returns: string
      }
      save_athlete_photo: {
        Args: {
          athlete: string
          by_user: string
          full_bytes: number
          full_id: string
          small_bytes: number
          small_id: string
        }
        Returns: undefined
      }
      save_scrapbook: {
        Args: { body: string }
        Returns: {
          body: string
          updated_at: string
        }[]
      }
      save_social_post: {
        Args: {
          details: Json
          expected_version?: number
          post_id?: string
          slot_id?: string
        }
        Returns: string
      }
      search_everything: {
        Args: { per_kind?: number; query: string }
        Returns: {
          detail: Json
          id: string
          kind: string
          rank: number
          snippet: string
          title: string
        }[]
      }
      send_design_review: {
        Args: {
          p_files: Json
          p_folder: string
          p_message: string
          p_reviewer: string
          p_task: string
          p_user: string
          p_version: string
        }
        Returns: string
      }
      send_sample_email: { Args: { kind: string }; Returns: string }
      set_admin_email: {
        Args: { enabled: boolean; kind: string; user_id: string }
        Returns: undefined
      }
      set_email_kind_enabled: {
        Args: { enabled: boolean; kind: string }
        Returns: undefined
      }
      set_email_sender: {
        Args: { delay_minutes: number; from_address: string }
        Returns: undefined
      }
      set_email_sending_paused: {
        Args: { paused: boolean }
        Returns: undefined
      }
      set_labels: {
        Args: { label_ids: string[]; project_id: string; task_id: string }
        Returns: undefined
      }
      set_my_availability: {
        Args: { blocks: Json; from_time: string; to_time: string }
        Returns: undefined
      }
      set_my_dashboard_layout: { Args: { layout: Json }; Returns: undefined }
      set_my_time_zone: { Args: { time_zone: string }; Returns: undefined }
      set_order_design_fee: {
        Args: { fee: number; order_id: string }
        Returns: undefined
      }
      set_social_status: {
        Args: {
          expected_version: number
          link?: string
          new_status: string
          note?: string
          post_id: string
        }
        Returns: undefined
      }
      submit_order_request: {
        Args: {
          addon_ids?: string[]
          contact_name: string
          email: string
          event_id?: string
          file_name: string
          lines: Json
          needed_by?: string
          notes: string
          organization_name: string
          phone: string
          race_date?: string
          race_name?: string
          website?: string
        }
        Returns: undefined
      }
      submit_quote_request: {
        Args: {
          country: string
          email: string
          first_name: string
          last_name: string
          message: string
          organization_name: string
          phone: string
          website?: string
        }
        Returns: undefined
      }
      take_removed_file_keys: {
        Args: { how_many: number }
        Returns: {
          id: string
          key: string
        }[]
      }
      user_last_sign_ins: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          last_sign_in_at: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
