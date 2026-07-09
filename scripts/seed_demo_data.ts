import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || '';

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing credentials in .env file");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

const addDays = (d: Date, days: number) => {
  const date = new Date(d);
  date.setDate(date.getDate() + days);
  return date.toISOString();
};

const subDays = (d: Date, days: number) => {
  const date = new Date(d);
  date.setDate(date.getDate() - days);
  return date.toISOString();
};

async function seed() {
  console.log("Connecting to Supabase...");
  
  // 1. Get or create Workspace & Profile
  let { data: workspaces, error: wsErr } = await supabase.from('workspaces').select('*');
  if (wsErr) {
    console.error("Error reading workspaces. Check if database migrations have been run:", wsErr);
    process.exit(1);
  }

  let { data: profiles, error: profErr } = await supabase.from('profiles').select('*');
  if (profErr) {
     console.error("Error reading profiles:", profErr);
     process.exit(1);
  }

  if (profiles.length === 0) {
    console.log("No profiles found. Database seems uninitialized.");
    console.log("Please log in or sign up via the app UI first to create your profile, then run this seed script.");
    process.exit(1);
  }

  let workspace = workspaces[0];
  if (!workspace) {
     console.log("No workspace found. Creating a default workspace 'Creative Studio'...");
     const { data: newWs, error: newWsErr } = await supabase.from('workspaces').insert([{
        name: 'Creative Studio',
        owner_id: profiles[0].id
     }]).select().single();
     if (newWsErr) {
        console.error("Failed to create workspace:", newWsErr);
        process.exit(1);
     }
     workspace = newWs;
  }

  console.log(`Using Workspace: ${workspace.name} (${workspace.id})`);

  // Ensure all profiles are members of this workspace
  for (const profile of profiles) {
     try {
       await supabase.from('workspace_members').insert([{
          workspace_id: workspace.id,
          user_id: profile.id,
          role: 'member',
          status: 'active'
       }]).select().single();
     } catch (e) {
       // ignore duplicates
     }
  }

  const ownerId = profiles[0].id;
  const memberIds = profiles.map(p => p.id);

  // Clear existing campaigns and tasks to prevent duplicates
  console.log("Clearing existing campaigns in this workspace...");
  const { data: existingCampaigns } = await supabase.from('campaigns').select('id').eq('workspace_id', workspace.id);
  if (existingCampaigns && existingCampaigns.length > 0) {
     const campaignIds = existingCampaigns.map(c => c.id);
     await supabase.from('content_tasks').delete().in('campaign_id', campaignIds);
     await supabase.from('sections').delete().in('campaign_id', campaignIds);
     await supabase.from('campaigns').delete().in('id', campaignIds);
  }

  // 2. Insert Campaigns
  console.log("Inserting Campaigns...");
  const campaignTemplates = [
    {
      name: 'Madrasah Awareness Campaign',
      description: 'Promoting excellence and global standards in education.',
      status: 'In Progress',
      health: 'On track',
      priority: 'High',
      privacy: 'Public workspace',
      color: '#4F46E5',
      icon: 'Megaphone',
      start_date: subDays(new Date(), 5).substring(0, 10),
      due_date: addDays(new Date(), 14).substring(0, 10),
      progress: 45
    },
    {
      name: 'Student Achievement Publication',
      description: 'Highlighting national and international award winners.',
      status: 'In Progress',
      health: 'At risk',
      priority: 'High',
      privacy: 'Team only',
      color: '#F59E0B',
      icon: 'Award',
      start_date: subDays(new Date(), 2).substring(0, 10),
      due_date: addDays(new Date(), 5).substring(0, 10),
      progress: 25
    },
    {
      name: 'Event Documentation Week',
      description: 'Media gathering, graduation coverage, and photos archive.',
      status: 'In Progress',
      health: 'On track',
      priority: 'Medium',
      privacy: 'Private',
      color: '#10B981',
      icon: 'Camera',
      start_date: subDays(new Date(), 1).substring(0, 10),
      due_date: addDays(new Date(), 2).substring(0, 10),
      progress: 80
    },
    {
      name: 'Policy Socialization Campaign',
      description: 'Announcements and Q&A explaining the new education standards.',
      status: 'Planning',
      health: 'Off track',
      priority: 'Urgent',
      privacy: 'Public workspace',
      color: '#EF4444',
      icon: 'FileText',
      start_date: subDays(new Date(), 10).substring(0, 10),
      due_date: subDays(new Date(), 1).substring(0, 10),
      progress: 10
    }
  ];

  const campaigns: any[] = [];
  for (const t of campaignTemplates) {
    const { data, error } = await supabase.from('campaigns').insert([{
      ...t,
      workspace_id: workspace.id,
      owner_id: ownerId
    }]).select().single();
    
    if (error) {
      console.error(`Failed to insert campaign ${t.name}:`, error);
      process.exit(1);
    }
    campaigns.push(data);
  }

  // 3. Insert Sections for each campaign
  console.log("Inserting Sections...");
  const sectionsList = ['Idea', 'Draft', 'In Design', 'In Review', 'Scheduled', 'Published'];
  const campaignSections: Record<string, any[]> = {};

  for (const campaign of campaigns) {
    campaignSections[campaign.id] = [];
    for (let i = 0; i < sectionsList.length; i++) {
      const { data, error } = await supabase.from('sections').insert([{
        workspace_id: workspace.id,
        campaign_id: campaign.id,
        name: sectionsList[i],
        position: i
      }]).select().single();

      if (error) {
        console.error("Failed to insert section:", error);
        process.exit(1);
      }
      campaignSections[campaign.id].push(data);
    }
  }

  // 4. Insert Content Tasks
  console.log("Inserting Content Tasks...");
  const taskTemplates = [
    // Madrasah Awareness Campaign (campaigns[0])
    {
      campaignIdx: 0,
      sectionName: 'In Design',
      title: 'Shoot Interview with Principal',
      description: 'Schedule a 1-hour session to record the principal explaining future plans.',
      priority: 'High',
      channel: 'YouTube',
      content_type: 'Long Video',
      status: 'In Design',
      approval_status: 'Draft',
      due_days: 5,
      assigneeIdx: 0
    },
    {
      campaignIdx: 0,
      sectionName: 'In Review',
      title: 'Instagram Carousel: Enrollment Info',
      description: 'Draft designs covering tuition, keys dates, and major courses.',
      priority: 'Medium',
      channel: 'Instagram',
      content_type: 'Carousel',
      status: 'In Review',
      approval_status: 'Review Requested',
      due_days: 2,
      assigneeIdx: 0
    },
    {
      campaignIdx: 0,
      sectionName: 'Idea',
      title: 'Draft Press Release: International Accreditation',
      description: 'Prepare announcements for regional news portals.',
      priority: 'Medium',
      channel: 'Press Release',
      content_type: 'Press Release',
      status: 'Idea',
      approval_status: 'Draft',
      due_days: 10,
      assigneeIdx: 0
    },
    {
      campaignIdx: 0,
      sectionName: 'Published',
      title: 'TikTok: A Day in the Life of a Student',
      description: 'Short dynamic tour of classrooms and laboratories.',
      priority: 'Low',
      channel: 'TikTok',
      content_type: 'Short Video',
      status: 'Published',
      approval_status: 'Published',
      due_days: -2,
      assigneeIdx: 0
    },
    
    // Student Achievement Publication (campaigns[1])
    {
      campaignIdx: 1,
      sectionName: 'Draft',
      title: 'Highlight National Science Olympiad Winner',
      description: 'Write caption and get high-res photos from the ceremony.',
      priority: 'High',
      channel: 'Instagram',
      content_type: 'Feed Post',
      status: 'Draft',
      approval_status: 'Draft',
      due_days: 3,
      assigneeIdx: 0
    },
    {
      campaignIdx: 1,
      sectionName: 'In Review',
      title: 'Post Winner Announcement Video',
      description: 'Edit short snippets from awards day and publish.',
      priority: 'High',
      channel: 'TikTok',
      content_type: 'Reel',
      status: 'In Review',
      approval_status: 'Needs Revision',
      due_days: -1,
      assigneeIdx: 0
    },

    // Event Documentation Week (campaigns[2])
    {
      campaignIdx: 2,
      sectionName: 'Published',
      title: 'Upload Graduation Day Photo Album',
      description: 'Upload full drive link to main community folders.',
      priority: 'Medium',
      channel: 'Website',
      content_type: 'Photo Documentation',
      status: 'Published',
      approval_status: 'Published',
      due_days: -2,
      assigneeIdx: 0
    }
  ];

  const createdTasks: any[] = [];
  for (const t of taskTemplates) {
     const campaign = campaigns[t.campaignIdx];
     const sections = campaignSections[campaign.id];
     const section = sections.find(s => s.name === t.sectionName) || sections[0];
     const assigneeId = memberIds[t.assigneeIdx % memberIds.length];

     const { data, error } = await supabase.from('content_tasks').insert([{
        workspace_id: workspace.id,
        campaign_id: campaign.id,
        section_id: section.id,
        title: t.title,
        description: t.description,
        status: t.status,
        priority: t.priority,
        channel: t.channel,
        content_type: t.content_type,
        approval_status: t.approval_status,
        assignee_id: assigneeId,
        creator_id: ownerId,
        start_date: subDays(new Date(), 1).substring(0, 10),
        due_date: (t.due_days >= 0 ? addDays(new Date(), t.due_days) : subDays(new Date(), Math.abs(t.due_days))).substring(0, 10),
        position: createdTasks.length
     }]).select().single();

     if (error) {
        console.error("Failed to insert task:", error);
        process.exit(1);
     }
     createdTasks.push(data);
  }

  // 5. Insert Activity Logs
  console.log("Inserting Activity Logs...");
  const activityLogs = [
     {
        workspace_id: workspace.id,
        actor_id: ownerId,
        entity_type: 'task',
        entity_id: createdTasks[3].id, // TikTok student
        action: 'changed status to Published',
        created_at: subDays(new Date(), 2)
     },
     {
        workspace_id: workspace.id,
        actor_id: ownerId,
        entity_type: 'task',
        entity_id: createdTasks[1].id, // Instagram Carousel
        action: 'changed approval status to Review Requested',
        created_at: subDays(new Date(), 1)
     },
     {
        workspace_id: workspace.id,
        actor_id: ownerId,
        entity_type: 'task',
        entity_id: createdTasks[5].id, // Winner video
        action: 'changed approval status to Needs Revision',
        created_at: subDays(new Date(), 1)
     },
     {
        workspace_id: workspace.id,
        actor_id: ownerId,
        entity_type: 'task',
        entity_id: createdTasks[6].id, // Graduation photos
        action: 'changed status to Published',
        created_at: subDays(new Date(), 2)
     }
  ];

  const { error: actErr } = await supabase.from('activity_logs').insert(activityLogs);
  if (actErr) {
     console.error("Failed to insert activity logs:", actErr);
  }

  console.log("Seeding complete! The database is now ready with realistic campaign and task workflow data.");
}

seed();
