import { apiFetch } from "./client";
import type { City, Seat, Trip, User } from "./types";

import { MOCK_MODE } from "./config";
import type { LoginInput, RegisterInput } from "../validation";

type Profile={id:number;name:string;username:string;email:string};
function profile(p:Profile):User {
  return {id:String(p.id),fullName:p.name,email:p.email,username:p.username}
}
export const authApi={
 login:({email,password}:LoginInput)=>MOCK_MODE ? apiFetch<User>("/auth/login",{method:"POST",body:{email,password}}) :
    apiFetch<Profile>("/auth/login",{method:"POST",body:{username:email,password}}).then(profile),
 register:({fullName,username,email,password}:RegisterInput)=>MOCK_MODE ?
    apiFetch<User>("/auth/register",{method:"POST",body:{fullName,username,email,password}}):
    apiFetch<Profile>("/auth/register",{method:"POST",body:{name:fullName,username,email,password}}).then(profile),
 logout:()=>apiFetch<void>("/auth/logout",{method:"POST"}),
 me:()=>MOCK_MODE ? apiFetch<User>("/auth/me"):apiFetch<Profile>("/auth/me").then(profile),
};
export const citiesApi={
 async search(q:string):Promise<City[]>{
    if(MOCK_MODE)return apiFetch<City[]>("/cities",{query:{q}});
    const names=await apiFetch<string[]>("/cities",{query:{q}});
    return names.map(name=>({id:name.toLowerCase(),name,state:""}))
 }
};
type Departure={id:number;operator:string;bus_type:string;departs_at:string;arrives_at:string;duration_minutes:number;fare_paise:number;capacity:number;available_seats:number};
export interface SeatMapResponse {tripId:string;seats:Seat[];simulated:boolean}
export const tripsApi={
 async search(input:{fromId:string;toId:string;date:string}):Promise<Trip[]>{
    if(MOCK_MODE)return apiFetch<Trip[]>("/trips",{query:input});
    const result=await apiFetch<{trips:Departure[]}>("/trips",{query:{from:input.fromId,to:input.toId,date:input.date}});
    return result.trips.map(t=>({id:String(t.id),operatorName:t.operator,busType:t.bus_type,departsAt:t.departs_at,arrivesAt:t.arrives_at,durationMinutes:t.duration_minutes,farePaise:t.fare_paise,seatsTotal:t.capacity,availableSeats:t.available_seats}))
 },
 async seats(tripId:string):Promise<SeatMapResponse>{
    const path="/trips/"+tripId+"/seats";
    if(MOCK_MODE)return apiFetch<SeatMapResponse>(path);
    const data=await apiFetch<{number:number;available:boolean}[]>(path);
    return {tripId,simulated:true,seats:data.map(s=>({no:s.number,status:s.available?"available":"blocked"}))}
 }
};

type Booking = {
 id:string; pnr:string; status:"confirmed"|"cancelled"; total_paise:number;
 trip:{origin:string;destination:string;departs_at:string;operator:string};
 seats:number[];
};
export const bookingsApi = {
 list:()=> MOCK_MODE ? Promise.resolve<Booking[]>([]) : apiFetch<Booking[]>("/bookings")
};
