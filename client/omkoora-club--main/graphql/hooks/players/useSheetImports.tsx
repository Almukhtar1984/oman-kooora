import { QueryResult, useQuery } from "@apollo/client";
import { SheetImports } from "../../";

interface VariableProps {
  idTeam?: string | null;
  kind?: string;
  limit?: number;
}

export const useSheetImports = (variables: VariableProps, skip = false): QueryResult<any, VariableProps> =>
  useQuery<any, VariableProps>(SheetImports, { variables, skip, fetchPolicy: "cache-and-network" });
