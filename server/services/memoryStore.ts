import { supabase } from '../supabase.js';

export async function getKnowledgeGraph(userId?: string): Promise<string> {
  const targetUserId = userId || 'global';
  
  try {
    const { data: entities, error: entityError } = await supabase
      .from('knowledge_entities')
      .select(`
        id,
        name,
        type,
        knowledge_observations (
          observation,
          created_at
        )
      `)
      .eq('user_id', targetUserId)
      .order('created_at', { referencedTable: 'knowledge_observations', ascending: false })
      .limit(25, { referencedTable: 'knowledge_observations' });
      
    if (entityError) {
      console.error('[memoryStore] Error fetching knowledge graph:', entityError);
      return '';
    }

    if (!entities || entities.length === 0) {
      return '';
    }

    let markdown = '';
    for (const entity of entities) {
      if (!entity.knowledge_observations || entity.knowledge_observations.length === 0) continue;
      markdown += `**${entity.name}** (${entity.type}):\n`;
      for (const obs of entity.knowledge_observations) {
        markdown += `- ${obs.observation}\n`;
      }
      markdown += '\n';
    }

    return markdown.trim();
  } catch (error) {
    console.error('[memoryStore] Unexpected error in getKnowledgeGraph:', error);
    return '';
  }
}

export async function addEntityObservation(
  userId: string | null,
  entityName: string,
  entityType: string,
  observation: string
): Promise<void> {
  const targetUserId = userId || 'global';
  
  try {
    const { data: entityData, error: upsertError } = await supabase
      .from('knowledge_entities')
      .upsert(
        { user_id: targetUserId, name: entityName, type: entityType },
        { onConflict: 'user_id, name' }
      )
      .select('id')
      .single();

    if (upsertError) {
      console.error('[memoryStore] Error upserting knowledge_entity:', upsertError);
      return;
    }
    
    if (entityData && entityData.id) {
      const { error: insertError } = await supabase
        .from('knowledge_observations')
        .insert({
          entity_id: entityData.id,
          observation: observation
        });
        
      if (insertError) {
        console.error('[memoryStore] Error inserting knowledge_observation:', insertError);
      }
    }
  } catch (error) {
    console.error('[memoryStore] Unexpected error in addEntityObservation:', error);
  }
}
