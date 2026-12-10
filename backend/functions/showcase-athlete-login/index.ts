import {createClient} from "npm:@supabase/supabase-js@2";
const admin=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
Deno.serve(async req=>{
 const headers={"Access-Control-Allow-Origin":"https://repformed.com","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Cache-Control":"no-store","Content-Type":"application/json"};
 const reply=(status:number,message:string)=>new Response(JSON.stringify({message}),{status,headers});
 if(req.method==="OPTIONS") return new Response(null,{headers});
 if(req.method!=="POST")return reply(405,"Use POST");
 const token=req.headers.get("authorization")?.replace(/^Bearer /i,"");
 if(!token)return reply(401,"Sign in as the parent.");
 const {data:{user}}=await admin.auth.getUser(token);
 if(!user||user.email?.toLowerCase()!=="repformed@gmail.com")return reply(403,"Parent access required.");
 const {profile,username,password}=await req.json().catch(()=>({}));
 if(typeof username!=="string"||!/^[a-z0-9][a-z0-9_.-]{2,29}$/i.test(username)||typeof password!=="string"||password.length<12||password.length>72)return reply(400,"Use a 3–30 character username and a 12–72 character password.");
 const {data:demo}=await admin.from("showcase_profiles").select("id").eq("id",profile).eq("owner_id",user.id).maybeSingle();
 if(!demo)return reply(403,"Select one of your demo athletes.");
 const {data:binding,error}=await admin.from("showcase_login_bindings").select("athlete_user_id").eq("profile_id",profile).maybeSingle();
 if(error)return reply(503,"Try again.");
 const email=username.toLowerCase()+"@athletes.repformed.invalid";
 if(binding){
 const res=await admin.auth.admin.updateUserById(binding.athlete_user_id,{email,password,email_confirm:true});
 return res.error?reply(409,"Unable to save these credentials."):reply(200,"Athlete login saved.");
 }
 const created=await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{showcase_profile:profile}});
 if(created.error)return reply(409,"Unable to create this username.");
 const bound=await admin.rpc("bind_showcase_login",{parent_id:user.id,athlete:profile,identity_id:created.data.user.id});
 if(bound.error){await admin.auth.admin.deleteUser(created.data.user.id);return reply(409,"Unable to link this athlete.");}
 return reply(200,"Athlete login saved.");
});