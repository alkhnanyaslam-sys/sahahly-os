import { auditOwnerAction, ownerJson, ownerTimeout } from "@/lib/owner-center";
import { guardOwnerApi, tableOf } from "@/lib/owner-questions-server";
import { createAdminClient } from "@/lib/supabase/server";
export const runtime="nodejs"; export const dynamic="force-dynamic";
export async function GET(request:Request){
  const denied=await guardOwnerApi(request,{scope:"subjects.manage"}); if(denied)return denied;
  const admin=createAdminClient();
  const {data,error}=await tableOf(admin,"curricula").select("*").order("created_at",{ascending:false}).limit(200).abortSignal(ownerTimeout(10000));
  if(error)return ownerJson({error:"ترحيل المناهج 055 غير مطبق أو تعذرت القراءة."},503);
  return ownerJson({curricula:data??[]});
}
export async function PATCH(request:Request){
  const denied=await guardOwnerApi(request,{write:true,scope:"subjects.manage"}); if(denied)return denied;
  let body:{id?:unknown;status?:unknown}; try{body=await request.json()}catch{return ownerJson({error:"الطلب مش مظبوط."},400)}
  const id=typeof body.id==="string"?body.id:""; const status=body.status;
  if(!id||!["draft","published","archived"].includes(String(status)))return ownerJson({error:"المنهج والحالة مطلوبان."},400);
  const admin=createAdminClient();
  const {error}=await tableOf(admin,"curricula").update({status,published_at:status==="published"?new Date().toISOString():null,updated_at:new Date().toISOString()}).eq("id",id).abortSignal(ownerTimeout(10000));
  if(error)return ownerJson({error:"تعذر تحديث حالة المنهج."},500);
  await auditOwnerAction({action:"curriculum.status",entityType:"curricula",entityId:id,details:{status}});
  return ownerJson({ok:true,id,status});
}
