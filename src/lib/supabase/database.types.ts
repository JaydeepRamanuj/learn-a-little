
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "attempts": {
                  Row: {
                    "created_at": string,"id": string,"is_correct": boolean,"owner_id": string,"question_id": string,"response": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_correct": boolean,"owner_id"?: string,"question_id": string,"response": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_correct"?: boolean,"owner_id"?: string,"question_id"?: string,"response"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attempts_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                },"episode_origins": {
                  Row: {
                    "created_at": string,"episode_id": string,"generated_at": string | null,"google_account": string | null,"id": string,"notebook_url": string | null,"owner_id": string,"prompt": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"episode_id": string,"generated_at"?: string | null,"google_account"?: string | null,"id"?: string,"notebook_url"?: string | null,"owner_id"?: string,"prompt"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"episode_id"?: string,"generated_at"?: string | null,"google_account"?: string | null,"id"?: string,"notebook_url"?: string | null,"owner_id"?: string,"prompt"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "episode_origins_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: true
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    }
                  ]
                },"episode_parts": {
                  Row: {
                    "bytes": number,"created_at": string,"duration_seconds": number,"episode_id": string,"id": string,"owner_id": string,"part_index": number,"start_seconds": number,"storage_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bytes": number,"created_at"?: string,"duration_seconds": number,"episode_id": string,"id"?: string,"owner_id"?: string,"part_index": number,"start_seconds"?: number,"storage_id": string
                  }
                  Update: {
                    "bytes"?: number,"created_at"?: string,"duration_seconds"?: number,"episode_id"?: string,"id"?: string,"owner_id"?: string,"part_index"?: number,"start_seconds"?: number,"storage_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "episode_parts_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    }
                  ]
                },"episode_tags": {
                  Row: {
                    "created_at": string,"episode_id": string,"id": string,"owner_id": string,"tag_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"episode_id": string,"id"?: string,"owner_id"?: string,"tag_id": string
                  }
                  Update: {
                    "created_at"?: string,"episode_id"?: string,"id"?: string,"owner_id"?: string,"tag_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "episode_tags_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "episode_tags_tag_id_fkey"
      columns: ["tag_id"]
isOneToOne: false
      referencedRelation: "tags"
      referencedColumns: ["id"]
    }
                  ]
                },"episodes": {
                  Row: {
                    "created_at": string,"duration_seconds": number,"id": string,"kind": string,"owner_id": string,"position": number,"poster_storage_id": string | null,"series_id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"duration_seconds"?: number,"id"?: string,"kind": string,"owner_id"?: string,"position"?: number,"poster_storage_id"?: string | null,"series_id": string,"title": string
                  }
                  Update: {
                    "created_at"?: string,"duration_seconds"?: number,"id"?: string,"kind"?: string,"owner_id"?: string,"position"?: number,"poster_storage_id"?: string | null,"series_id"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "episodes_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "series"
      referencedColumns: ["id"]
    }
                  ]
                },"invite_codes": {
                  Row: {
                    "code_hash": string,"created_at": string,"expires_at": string,"id": string,"max_uses": number,"note": string,"owner_id": string,"revoked_at": string | null,"uses": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code_hash": string,"created_at"?: string,"expires_at": string,"id"?: string,"max_uses": number,"note"?: string,"owner_id"?: string,"revoked_at"?: string | null,"uses"?: number
                  }
                  Update: {
                    "code_hash"?: string,"created_at"?: string,"expires_at"?: string,"id"?: string,"max_uses"?: number,"note"?: string,"owner_id"?: string,"revoked_at"?: string | null,"uses"?: number
                  }
                  Relationships: [
                    
                  ]
                },"marks": {
                  Row: {
                    "at_seconds": number,"created_at": string,"episode_id": string,"id": string,"owner_id": string,"reason": string,"resolved_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "at_seconds": number,"created_at"?: string,"episode_id": string,"id"?: string,"owner_id"?: string,"reason"?: string,"resolved_at"?: string | null
                  }
                  Update: {
                    "at_seconds"?: number,"created_at"?: string,"episode_id"?: string,"id"?: string,"owner_id"?: string,"reason"?: string,"resolved_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "marks_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    }
                  ]
                },"materials": {
                  Row: {
                    "body_md": string | null,"created_at": string,"episode_id": string | null,"id": string,"kind": string,"owner_id": string,"series_id": string | null,"storage_id": string | null,"title": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body_md"?: string | null,"created_at"?: string,"episode_id"?: string | null,"id"?: string,"kind": string,"owner_id"?: string,"series_id"?: string | null,"storage_id"?: string | null,"title": string,"url"?: string | null
                  }
                  Update: {
                    "body_md"?: string | null,"created_at"?: string,"episode_id"?: string | null,"id"?: string,"kind"?: string,"owner_id"?: string,"series_id"?: string | null,"storage_id"?: string | null,"title"?: string,"url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "materials_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "materials_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "series"
      referencedColumns: ["id"]
    }
                  ]
                },"mcp_tokens": {
                  Row: {
                    "created_at": string,"id": string,"last_four": string,"last_used_at": string | null,"name": string,"owner_id": string,"revoked_at": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"last_four": string,"last_used_at"?: string | null,"name": string,"owner_id"?: string,"revoked_at"?: string | null,"token_hash": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"last_four"?: string,"last_used_at"?: string | null,"name"?: string,"owner_id"?: string,"revoked_at"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notes": {
                  Row: {
                    "at_seconds": number,"body_md": string,"created_at": string,"episode_id": string,"frame_storage_id": string | null,"id": string,"kind": string,"owner_id": string,"search": unknown,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at_seconds": number,"body_md": string,"created_at"?: string,"episode_id": string,"frame_storage_id"?: string | null,"id"?: string,"kind"?: string,"owner_id"?: string,"search"?: never,"updated_at"?: string
                  }
                  Update: {
                    "at_seconds"?: number,"body_md"?: string,"created_at"?: string,"episode_id"?: string,"frame_storage_id"?: string | null,"id"?: string,"kind"?: string,"owner_id"?: string,"search"?: never,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notes_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    }
                  ]
                },"password_resets": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"owner_id": string,"token_hash": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"owner_id": string,"token_hash": string,"used_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"owner_id"?: string,"token_hash"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "can_ask": boolean,"created_at": string,"disabled_at": string | null,"owner_id": string,"username": string
                  }
                  ComputedFields: never
                  Insert: {
                    "can_ask"?: boolean,"created_at"?: string,"disabled_at"?: string | null,"owner_id"?: string,"username": string
                  }
                  Update: {
                    "can_ask"?: boolean,"created_at"?: string,"disabled_at"?: string | null,"owner_id"?: string,"username"?: string
                  }
                  Relationships: [
                    
                  ]
                },"progress": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"episode_id": string,"id": string,"owner_id": string,"position_seconds": number,"recorded_at": string,"tab": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"created_at"?: string,"episode_id": string,"id"?: string,"owner_id"?: string,"position_seconds": number,"recorded_at": string,"tab"?: string | null
                  }
                  Update: {
                    "completed_at"?: string | null,"created_at"?: string,"episode_id"?: string,"id"?: string,"owner_id"?: string,"position_seconds"?: number,"recorded_at"?: string,"tab"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "progress_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    }
                  ]
                },"questions": {
                  Row: {
                    "answer": string,"at_seconds": number,"created_at": string,"episode_id": string,"explanation": string,"id": string,"kind": string,"options": Json | null,"owner_id": string,"position": number,"prompt": string,"retired_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answer": string,"at_seconds": number,"created_at"?: string,"episode_id": string,"explanation": string,"id"?: string,"kind": string,"options"?: Json | null,"owner_id"?: string,"position": number,"prompt": string,"retired_at"?: string | null
                  }
                  Update: {
                    "answer"?: string,"at_seconds"?: number,"created_at"?: string,"episode_id"?: string,"explanation"?: string,"id"?: string,"kind"?: string,"options"?: Json | null,"owner_id"?: string,"position"?: number,"prompt"?: string,"retired_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "questions_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    }
                  ]
                },"review_items": {
                  Row: {
                    "created_at": string,"due_on": string,"finished_at": string | null,"id": string,"owner_id": string,"question_id": string,"step": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"due_on": string,"finished_at"?: string | null,"id"?: string,"owner_id"?: string,"question_id": string,"step": number
                  }
                  Update: {
                    "created_at"?: string,"due_on"?: string,"finished_at"?: string | null,"id"?: string,"owner_id"?: string,"question_id"?: string,"step"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "review_items_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                },"series": {
                  Row: {
                    "cover_storage_id": string | null,"created_at": string,"description": string,"id": string,"owner_id": string,"position": number,"public_since": string | null,"slug": string,"title": string,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cover_storage_id"?: string | null,"created_at"?: string,"description"?: string,"id"?: string,"owner_id"?: string,"position"?: number,"public_since"?: string | null,"slug": string,"title": string,"visibility"?: string
                  }
                  Update: {
                    "cover_storage_id"?: string | null,"created_at"?: string,"description"?: string,"id"?: string,"owner_id"?: string,"position"?: number,"public_since"?: string | null,"slug"?: string,"title"?: string,"visibility"?: string
                  }
                  Relationships: [
                    
                  ]
                },"series_members": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"expires_at": string,"id": string,"invited_email": string | null,"owner_id": string,"removed_at": string | null,"series_id": string,"show_owner_notes": boolean,"token_hash": string | null,"tries": number,"tries_since": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"expires_at"?: string,"id"?: string,"invited_email"?: string | null,"owner_id"?: string,"removed_at"?: string | null,"series_id": string,"show_owner_notes"?: boolean,"token_hash"?: string | null,"tries"?: number,"tries_since"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"expires_at"?: string,"id"?: string,"invited_email"?: string | null,"owner_id"?: string,"removed_at"?: string | null,"series_id"?: string,"show_owner_notes"?: boolean,"token_hash"?: string | null,"tries"?: number,"tries_since"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "series_members_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "series"
      referencedColumns: ["id"]
    }
                  ]
                },"series_saves": {
                  Row: {
                    "created_at": string,"id": string,"owner_id": string,"series_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"owner_id"?: string,"series_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"owner_id"?: string,"series_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "series_saves_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "series"
      referencedColumns: ["id"]
    }
                  ]
                },"storage_deletions": {
                  Row: {
                    "attempts": number,"created_at": string,"id": string,"last_error": string | null,"not_before": string,"owner_id": string,"storage_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"id"?: string,"last_error"?: string | null,"not_before": string,"owner_id": string,"storage_id": string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"id"?: string,"last_error"?: string | null,"not_before"?: string,"owner_id"?: string,"storage_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"storage_usage": {
                  Row: {
                    "created_at": string,"fetched_at": string,"owner_id": string,"payload": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"fetched_at": string,"owner_id"?: string,"payload": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"fetched_at"?: string,"owner_id"?: string,"payload"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"tags": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"owner_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"owner_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"owner_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"transcript_chunks": {
                  Row: {
                    "created_at": string,"embedding": string,"end_seconds": number,"episode_id": string,"id": string,"owner_id": string,"start_seconds": number,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"embedding": string,"end_seconds": number,"episode_id": string,"id"?: string,"owner_id"?: string,"start_seconds": number,"text": string
                  }
                  Update: {
                    "created_at"?: string,"embedding"?: string,"end_seconds"?: number,"episode_id"?: string,"id"?: string,"owner_id"?: string,"start_seconds"?: number,"text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transcript_chunks_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    }
                  ]
                },"transcript_segments": {
                  Row: {
                    "created_at": string,"end_seconds": number,"episode_id": string,"id": string,"owner_id": string,"search": unknown,"start_seconds": number,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_seconds": number,"episode_id": string,"id"?: string,"owner_id"?: string,"search"?: never,"start_seconds": number,"text": string
                  }
                  Update: {
                    "created_at"?: string,"end_seconds"?: number,"episode_id"?: string,"id"?: string,"owner_id"?: string,"search"?: never,"start_seconds"?: number,"text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transcript_segments_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    }
                  ]
                },"user_settings": {
                  Row: {
                    "avatar": string | null,"captions": boolean,"control_size": string,"created_at": string,"display_name": string,"high_contrast": boolean,"icon_labels": boolean,"is_owner": boolean,"keep_screen_on": boolean,"language": string,"less_motion": boolean,"owner_id": string,"pause_while_typing": boolean,"playback_speed": number,"read_aloud": boolean,"simple_view": boolean,"text_size": string,"timezone": string | null,"weekly_goal_minutes": number
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar"?: string | null,"captions"?: boolean,"control_size"?: string,"created_at"?: string,"display_name"?: string,"high_contrast"?: boolean,"icon_labels"?: boolean,"is_owner"?: boolean,"keep_screen_on"?: boolean,"language"?: string,"less_motion"?: boolean,"owner_id"?: string,"pause_while_typing"?: boolean,"playback_speed"?: number,"read_aloud"?: boolean,"simple_view"?: boolean,"text_size"?: string,"timezone"?: string | null,"weekly_goal_minutes"?: number
                  }
                  Update: {
                    "avatar"?: string | null,"captions"?: boolean,"control_size"?: string,"created_at"?: string,"display_name"?: string,"high_contrast"?: boolean,"icon_labels"?: boolean,"is_owner"?: boolean,"keep_screen_on"?: boolean,"language"?: string,"less_motion"?: boolean,"owner_id"?: string,"pause_while_typing"?: boolean,"playback_speed"?: number,"read_aloud"?: boolean,"simple_view"?: boolean,"text_size"?: string,"timezone"?: string | null,"weekly_goal_minutes"?: number
                  }
                  Relationships: [
                    
                  ]
                },"watch_log": {
                  Row: {
                    "created_at": string,"day": string,"episode_id": string,"id": string,"owner_id": string,"seconds_watched": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day": string,"episode_id": string,"id"?: string,"owner_id"?: string,"seconds_watched": number
                  }
                  Update: {
                    "created_at"?: string,"day"?: string,"episode_id"?: string,"id"?: string,"owner_id"?: string,"seconds_watched"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "watch_log_episode_id_fkey"
      columns: ["episode_id"]
isOneToOne: false
      referencedRelation: "episodes"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token_hash": string,"p_user_id": string }; Returns: string
                           },
"account_exists":
{ Args: { "p_email": string }; Returns: boolean
                           },
"answer_question":
{ Args: { "p_after": Json,"p_attempt_id": string,"p_before": Json,"p_is_correct": boolean,"p_question_id": string,"p_response": string }; Returns: boolean
                           },
"can_view_episode":
{ Args: { "episode_id": string }; Returns: boolean
                           },
"can_view_series":
{ Args: { "series_id": string }; Returns: boolean
                           },
"create_episode":
{ Args: { "p_kind": string,"p_parts": Json,"p_poster"?: string,"p_series_id": string,"p_title": string }; Returns: string
                           },
"discover_series":
{ Args: { "p_offset": number,"p_query": string }; Returns: {
              "episode_count": number,"id": string,"public_since": string,"slug": string,"title": string,"total_seconds": number,"username": string
            }[]
                           },
"give_back_code":
{ Args: { "p_code_id": string }; Returns: undefined
                           },
"in_my_library":
{ Args: { "series_id": string }; Returns: boolean
                           },
"is_active":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_app_owner":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_shown_notes":
{ Args: { "author": string,"episode_id": string }; Returns: boolean
                           },
"leave_series":
{ Args: { "p_series_id": string }; Returns: undefined
                           },
"log_watch":
{ Args: { "p_day": string,"p_episode_id": string,"p_seconds": number }; Returns: undefined
                           },
"match_chunks":
{ Args: { "p_embedding": string,"p_limit": number,"p_series_id": string }; Returns: {
              "distance": number,"end_seconds": number,"episode_id": string,"start_seconds": number,"text": string
            }[]
                           },
"may_ask":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"my_library":
{ Args: Record<PropertyKey, never>; Returns: {
              "cover_storage_id": string | null,
"created_at": string,
"description": string,
"id": string,
"owner_id": string,
"position": number,
"public_since": string | null,
"slug": string,
"title": string,
"visibility": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "series"
        isOneToOne: false
        isSetofReturn: true
      } },
"others_keep_notes":
{ Args: { "p_episode_id"?: string,"p_series_id": string }; Returns: boolean
                           },
"owns_episode":
{ Args: { "episode_id": string }; Returns: boolean
                           },
"owns_series":
{ Args: { "series_id": string }; Returns: boolean
                           },
"read_invitation":
{ Args: { "p_token_hash": string,"p_try"?: boolean }; Returns: {
              "accepted_by": string,"has_account": boolean,"invited_email": string,"series_slug": string,"series_title": string,"too_many": boolean
            }[]
                           },
"reorder_episodes":
{ Args: { "p_ids": (string)[],"p_series_id": string }; Returns: undefined
                           },
"reorder_series":
{ Args: { "p_ids": (string)[] }; Returns: undefined
                           },
"replace_chunks":
{ Args: { "p_chunks": Json,"p_episode_id": string,"p_owner_id": string,"p_transcript_at": string }; Returns: number
                           },
"replace_transcript":
{ Args: { "p_episode_id": string,"p_owner_id": string,"p_segments": Json }; Returns: number
                           },
"save_chunks":
{ Args: { "p_chunks": Json,"p_episode_id": string,"p_transcript_at": string }; Returns: number
                           },
"save_progress":
{ Args: { "p_complete"?: boolean,"p_episode_id": string,"p_known"?: string,"p_position": number,"p_recorded_at": string,"p_tab"?: string }; Returns: {
              "finished": boolean,"position_seconds": number,"recorded_at": string
            }[]
                           },
"save_quiz":
{ Args: { "p_episode_id": string,"p_owner_id": string,"p_questions": Json }; Returns: number
                           },
"save_transcript":
{ Args: { "p_episode_id": string,"p_segments": Json }; Returns: number
                           },
"search_all":
{ Args: { "p_limit": number,"p_query": string }; Returns: {
              "at_seconds": number,"episode_id": string,"episode_title": string,"kind": string,"rank": number,"series_title": string,"snippet": string
            }[]
                           },
"search_words":
{ Args: { "p_text": string }; Returns: unknown
                           },
"share_with":
{ Args: { "p_series_id": string,"p_username": string }; Returns: string
                           },
"tag_episode":
{ Args: { "p_episode_id": string,"p_name": string }; Returns: string
                           },
"take_code":
{ Args: { "p_code_hash": string }; Returns: string
                           },
"weak_questions":
{ Args: { "p_limit"?: number,"p_owner_id": string,"p_series_slug"?: string }; Returns: {
              "answer": string,"at_seconds": number,"episode_id": string,"episode_title": string,"kind": string,"options": Json,"prompt": string,"question_id": string,"series_title": string,"times_asked": number,"times_wrong": number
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
